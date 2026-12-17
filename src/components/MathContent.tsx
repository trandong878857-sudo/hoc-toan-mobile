// Một WebView duy nhất cho cả vùng nội dung toán (chốt 11/12 sau rà soát
// Gemini): KaTeX đóng gói sẵn trong app (không CDN), hình TikZ lấy PNG từ
// server getTikzImage (thử lại sau 4s rồi 8s, cache theo mã), render lỗi
// thì hiện mã gốc. Danh sách FlatList không dùng component này trong item.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent } from 'react-native-webview';
import { getTikzImage, resolveMediaUrl } from '../lib/api';
import { KATEX_CSS, KATEX_JS } from '../lib/katexBundle';
import { ACCENT } from './PrimaryButton';

// Kiểu generic của react-native-webview xung đột với RN 0.88 — ép kiểu tại đây.
const WebView = RNWebView as React.ComponentType<Record<string, unknown>>;

export type MathSection = {
  id: string;
  tex: string;
  options?: string[];
  selectedIndex?: number | null;
  correctIndex?: number | null;
  explanationTex?: string;
  badge?: string;
};

type Props = {
  tex?: string;
  sections?: MathSection[];
  onSelectOption?: (sectionId: string, optionIndex: number) => void;
  autoHeight?: boolean;
  style?: ViewStyle;
};

const TIKZ_RE = /@@TIKZ@@([\s\S]*?)@@\/TIKZ@@|\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g;

// Cache URL TikZ theo mã trong phiên chạy app (server cũng cache theo hash).
const tikzCache = new Map<string, string | null>();
const tikzInFlight = new Map<string, Promise<string | null>>();

async function fetchTikz(code: string): Promise<string | null> {
  if (tikzCache.has(code)) return tikzCache.get(code) ?? null;
  const existing = tikzInFlight.get(code);
  if (existing) return existing;
  const run = (async () => {
    // Máy chủ chỉ biên dịch tối đa 2 hình cùng lúc: thử lại sau 4s, 8s.
    // Chỉ cache null khi máy chủ đã trả lời dứt khoát {url: null} (lỗi biên
    // dịch / vẫn bận sau các lần thử). Nếu mọi lần thử đều lỗi mạng thì
    // không cache, để lần hiện tiếp theo thử lại thay vì mất hình cả phiên.
    let sawDefinitiveResponse = false;
    for (const wait of [0, 4000, 8000]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      try {
        const res = await getTikzImage(code);
        if (res.url) {
          const url = resolveMediaUrl(res.url);
          tikzCache.set(code, url);
          return url;
        }
        sawDefinitiveResponse = true;
      } catch {
        // lỗi mạng: thử lại ở vòng sau
      }
    }
    if (sawDefinitiveResponse) tikzCache.set(code, null);
    return null;
  })();
  tikzInFlight.set(code, run);
  try {
    return await run;
  } finally {
    tikzInFlight.delete(code);
  }
}

function extractTikz(tex: string, codes: string[]): string {
  return tex.replace(TIKZ_RE, (match, inner: string | undefined) => {
    const code = (inner ?? match).trim();
    const full = code.includes('\\begin{tikzpicture}')
      ? code
      : `\\begin{tikzpicture}${code}\\end{tikzpicture}`;
    const idx = codes.indexOf(full);
    if (idx >= 0) return `\u0001TIKZ${idx}\u0001`;
    codes.push(full);
    return `\u0001TIKZ${codes.length - 1}\u0001`;
  });
}

// JS chạy trong WebView: tách đoạn TeX và vẽ bằng KaTeX.
// Ảnh trong nội dung có thể là đường dẫn tương đối /media/... của máy chủ:
// đổi thành URL tuyệt đối trước khi chèn vào HTML.
const RENDER_JS = String.raw`
function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function mediaUrl(u){
  if(/^(https?:|data:|blob:|\/\/)/i.test(u))return u;
  return 'https://hocgihocdi.online'+(u.charAt(0)==='/'?'':'/')+u;
}
function stripDapAn(s){
  var out='',i=0;
  while(true){
    var j=s.indexOf('\\dapAn',i);
    if(j<0){out+=s.slice(i);break;}
    out+=s.slice(i,j);
    var k=j+6;
    while(k<s.length&&(s[k]===' '||s[k]==='\t'))k++;
    if(s[k]!=='{'){out+='\\dapAn';i=j+6;continue;}
    var depth=0,end=-1;
    for(var p=k;p<s.length;p++){
      if(s[p]==='{')depth++;
      else if(s[p]==='}'){depth--;if(depth===0){end=p;break;}}
    }
    if(end<0){out+=s.slice(j);break;}
    i=end+1;
  }
  return out;
}
function katexHtml(tex,display){
  // Giới hạn: phần x tiến tới phải nằm DƯỚI chữ lim, kể cả công thức inline
  // (mặc định KaTeX đặt lệch sang phải như số mũ). Chèn \\limits ngay sau
  // \\lim khi chưa có; (?![a-zA-Z]) loại trừ \\limsup/\\liminf (lệnh khác),
  // (?!\s*\\limits...) tránh nhân đôi khi đã có \\limits (kể cả cách khoảng
  // trắng). Khoảng trắng sau \\lim được giữ nguyên: \\lim \\limits không đổi,
  // \\lim _{x} thành \\lim\\limits _{x} (KaTeX vẫn hiểu).
  var t=tex.replace(/\\lim(?![a-zA-Z])(?:\s*\\nolimits(?![a-zA-Z]))?(?!\s*\\limits(?![a-zA-Z]))/g,'\\lim\\limits');
  try{return katex.renderToString(t,{displayMode:!!display,throwOnError:false,strict:'ignore',trust:false});}
  catch(e){return '<code class="raw">'+esc(tex)+'</code>';}
}
var NAKED=/^\\(displaystyle|d?frac|tfrac|sqrt|sin|cos|tan|cot|log|ln|lim|sum|prod|int|vec|overline|underline|widehat|widetilde|mathbb|mathcal|mathrm|mathbf|operatorname|infty|alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|rho|sigma|Sigma|phi|varphi|omega|Omega|leq|geq|neq|approx|times|cdot|pm|mp|in|notin|subset|subseteq|cup|cap|parallel|equiv|perp|big|Big|bigg|Bigg|left|right|to|rightarrow|leftarrow|Rightarrow|Leftrightarrow|forall|exists|varnothing|emptyset|begin)\b/;
var VN_STOP_RE=/(?:^|\s)(?:và|hoặc|với\s+mọi|với|của|trên|trong|tại|khi|nên|thì|là|cắt|chéo\s+nhau|song\s+song|vuông\s+góc|khoảng|đoạn|hàm\s+số|đồ\s+thị|phương\s+trình|giá\s+trị|điểm|đường\s+thẳng|mặt\s+phẳng|thuộc|bằng|lớn\s+hơn|nhỏ\s+hơn|nhất|cho|có|không|để|biết|tìm|tính)(?=\s|$|[.,;:?!])/i;
function balanceDollars(raw){
  return String(raw||'').split('\n').map(function(line){
    var pos=[];
    for(var i=0;i<line.length;i++){
      if(line[i]!=='$')continue;
      var sl=0;for(var k=i-1;k>=0&&line[k]==='\\';k--)sl++;
      if(sl%2===1)continue;
      if(line[i+1]==='$'){i++;continue;}
      pos.push(i);
    }
    if(pos.length%2===0)return line;
    for(var idx=0;idx<pos.length;idx+=2){
      var open=pos[idx],next=pos[idx+1];
      var inner=line.slice(open+1,next!=null?next:line.length);
      var cleanInner=inner.replace(/\\(?:text|mbox|textrm)\s*\{[^{}]*\}/g,function(m){return new Array(m.length+1).join(' ');});
      var vm=VN_STOP_RE.exec(cleanInner);
      if(vm){
        var cut=open+1+vm.index;
        while(cut>open+1&&/[\s.,;:?!]/.test(line[cut-1]))cut--;
        if(cut>open+1)return line.slice(0,cut)+'$'+line.slice(cut);
      }
      if(next==null){
        var c2=line.length;
        while(c2>open+1&&/[\s.,;:?!]/.test(line[c2-1]))c2--;
        if(c2>open+1)return line.slice(0,c2)+'$'+line.slice(c2);
      }
    }
    return line;
  }).join('\n');
}
function nakedEnd(s,start){
  var i=start,sawGroup=false;
  while(i<s.length){
    var c=s[i];
    if(c==='\\'){
      var m=/^\\[a-zA-Z]+|^\\[,;:! ]/.exec(s.slice(i));
      if(!m)break;
      i+=m[0].length;continue;
    }
    if(c==='{'){
      var depth=0;
      while(i<s.length){if(s[i]==='{')depth++;else if(s[i]==='}'){depth--;if(depth===0){i++;break;}}i++;}
      sawGroup=true;continue;
    }
    if(c==='_'||c==='^'){
      i++;
      if(s[i]==='{'){var d=0;while(i<s.length){if(s[i]==='{')d++;else if(s[i]==='}'){d--;if(d===0){i++;break;}}i++;}}
      else if(i<s.length)i++;
      sawGroup=true;continue;
    }
    if(c===' '){
      var rest=s.slice(i+1);
      if(/^(?:\\[a-zA-Z]+|[=+\-*/<>|()[\]]|[0-9]+|[A-Za-z](?:[_^](?:\{[^{}]+\}|[A-Za-z0-9]))?(?=$|[\s.,;:?!)=+\-*/<>]))/.test(rest)&&!/^[A-Za-z]*[À-ỹ]/.test(rest)){
        i++;continue;
      }
      break;
    }
    if(/[0-9+\-*/=<>()[\]|]/.test(c)){i++;continue;}
    if(/[A-Za-z]/.test(c)){
      var wm=/^[A-Za-zÀ-ỹ]+/.exec(s.slice(i));
      if(wm&&wm[0].length===1){i++;continue;}
      break;
    }
    if((c==='.'||c===',')&&/[0-9]/.test(s[i-1]||'')&&/[0-9]/.test(s[i+1]||'')){i++;continue;}
    break;
  }
  while(i>start&&/[\s.,;:?!]/.test(s[i-1]))i--;
  return i;
}
function inlineHtml(s){
  s=balanceDollars(s);
  var out='',i=0;
  while(i<s.length){
    var rest=s.slice(i);
    var m;
    if((m=/^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(rest))){
      out+='<img class="mdimg" src="'+esc(mediaUrl(m[2]))+'" alt="'+esc(m[1])+'"/>';i+=m[0].length;continue;
    }
    if(rest.indexOf('$$')===0){var e=s.indexOf('$$',i+2);if(e>0){out+=katexHtml(s.slice(i+2,e),true);i=e+2;continue;}}
    if(rest.indexOf('\\[')===0){var e2=s.indexOf('\\]',i+2);if(e2>0){out+=katexHtml(s.slice(i+2,e2),true);i=e2+2;continue;}}
    if(rest.indexOf('\\(')===0){var e3=s.indexOf('\\)',i+2);if(e3>0){out+=katexHtml(s.slice(i+2,e3),false);i=e3+2;continue;}}
    if(s[i]==='$'&&s[i-1]!=='\\'){var e4=s.indexOf('$',i+1);if(e4>i+1){out+=katexHtml(s.slice(i+1,e4),false);i=e4+1;continue;}}
    if((m=/^\\(textbf|textit|emph)\{/.exec(rest))){
      var depth=0,end=-1;
      for(var p=m[0].length-1;p<rest.length;p++){if(rest[p]==='{')depth++;else if(rest[p]==='}'){depth--;if(depth===0){end=p;break;}}}
      if(end>0){
        var inner=inlineHtml(rest.slice(m[0].length,end));
        out+=m[1]==='textbf'?'<strong>'+inner+'</strong>':'<em>'+inner+'</em>';
        i+=end+1;continue;
      }
    }
    if(rest.indexOf('\\\\')===0){out+='<br/>';i+=2;continue;}
    if((m=/^\*\*([^*]+)\*\*/.exec(rest))){out+='<strong>'+inlineHtml(m[1])+'</strong>';i+=m[0].length;continue;}
    if((m=/^\*([^*]+)\*/.exec(rest))){out+='<em>'+inlineHtml(m[1])+'</em>';i+=m[0].length;continue;}
    if((m=/^\x60([^\x60]+)\x60/.exec(rest))){out+='<code>'+esc(m[1])+'</code>';i+=m[0].length;continue;}
    if((m=/^([A-Za-z](?:_[A-Za-z0-9]|\^[A-Za-z0-9])?\s*)(\\(?:parallel|equiv|perp|in|notin|subset|subseteq|leq|geq|neq|approx|to|rightarrow)\b)/.exec(rest))&&(i===0||/[\s(]/.test(s[i-1]))){
      var endRel=nakedEnd(s,i+m[1].length);
      if(endRel>i){out+=katexHtml(s.slice(i,endRel).trim(),false);i=endRel;continue;}
    }
    if(s[i]==='\\'&&NAKED.test(rest)){
      var endN=nakedEnd(s,i);
      if(endN>i){var tex=s.slice(i,endN).trim();out+=katexHtml(tex,tex.indexOf('\\begin')>=0);i=endN;continue;}
    }
    if(s[i]==='\n'){out+='<br/>';i++;continue;}
    out+=esc(s[i]);i++;
  }
  return out;
}
function tabularHtml(block){
  var body=block.replace(/\\begin\{tabular\}(\{[^{}]*\})?/,'').replace(/\\end\{tabular\}/,'');
  body=body.replace(/\\hline/g,'').replace(/\\cline\{[^}]*\}/g,'');
  var rows=body.split(/\\\\/).map(function(r){return r.trim();}).filter(Boolean);
  var html='<table class="tab">';
  rows.forEach(function(row){
    html+='<tr>';
    row.split('&').forEach(function(cell){
      var c=cell.trim(),span=1;
      var mm=/\\multicolumn\{(\d+)\}\{[^}]*\}\{([\s\S]*)\}/.exec(c);
      if(mm){span=parseInt(mm[1],10);c=mm[2];}
      var mr=/\\multirow\{(\d+)\}\{[^}]*\}\{([\s\S]*)\}/.exec(c);
      if(mr)c=mr[2];
      var bold=/^\*\*([\s\S]*)\*\*$/.exec(c);
      var inner=inlineHtml(bold?bold[1]:c);
      html+='<td'+(span>1?' colspan="'+span+'"':'')+'>'+(bold?'<strong>'+inner+'</strong>':inner)+'</td>';
    });
    html+='</tr>';
  });
  return html+'</table>';
}
function texHtml(tex,tikzUrls){
  var s=stripDapAn(tex||'');
  s=s.replace(/\\begin\{center\}|\\end\{center\}|\\centering|\\small|\\footnotesize|\\normalsize|\\large/g,'');
  var parts=[],last=0,m;
  var re=/\\begin\{tabular\}[\s\S]*?\\end\{tabular\}/g;
  while((m=re.exec(s))){
    parts.push(inlineHtml(s.slice(last,m.index)));
    parts.push(tabularHtml(m[0]));
    last=m.index+m[0].length;
  }
  parts.push(inlineHtml(s.slice(last)));
  var html=parts.join('');
  html=html.replace(/\u0001TIKZ(\d+)\u0001/g,function(_,n){
    var url=tikzUrls[Number(n)];
    if(url)return '<div class="tikz"><img src="'+esc(url)+'"/></div>';
    if(url===null)return '<div class="tikzfail">Không vẽ được hình.</div>';
    return '<div class="tikzload">Đang vẽ hình…</div>';
  });
  return html;
}
var LETTERS=['A','B','C','D','E','F'];
// Báo chiều cao nội dung về RN mỗi khi nó đổi (ảnh TikZ/markdown tải xong,
// font KaTeX nạp xong), không chỉ một lần lúc render. Đo #root (không đo
// documentElement.scrollHeight, vốn tối thiểu bằng chiều cao viewport nên
// sẽ phình dần khi RN tăng chiều cao WebView). Chỉ gửi khi lệch >1px.
var lastPostedHeight=0;
function postHeight(){
  var root=document.getElementById('root');
  if(!root||root.childNodes.length===0)return;
  var h=root.offsetHeight+8;
  if(Math.abs(h-lastPostedHeight)<=1)return;
  lastPostedHeight=h;
  window.ReactNativeWebView.postMessage(JSON.stringify({type:'height',height:h}));
}
if(typeof ResizeObserver!=='undefined'){
  new ResizeObserver(function(){postHeight();}).observe(document.getElementById('root'));
}
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){postHeight();});
function render(payload){
  var html='';
  payload.sections.forEach(function(sec){
    html+='<div class="section">';
    if(sec.badge)html+='<div class="badge">'+esc(sec.badge)+'</div>';
    html+='<div class="prompt">'+texHtml(sec.tex,payload.tikzUrls)+'</div>';
    if(sec.options&&sec.options.length){
      html+='<div class="options">';
      sec.options.forEach(function(opt,idx){
        var cls='option';
        if(sec.correctIndex!=null&&idx===sec.correctIndex)cls+=' correct';
        else if(sec.selectedIndex===idx&&sec.correctIndex!=null)cls+=' wrong';
        else if(sec.selectedIndex===idx)cls+=' selected';
        html+='<button class="'+cls+'" data-sec="'+esc(sec.id)+'" data-idx="'+idx+'"><span class="letter">'+LETTERS[idx]+'.</span><span>'+texHtml(opt,payload.tikzUrls)+'</span></button>';
      });
      html+='</div>';
    }
    if(sec.explanationTex){
      html+='<div class="explain"><div class="explain-title">Lời giải</div>'+texHtml(sec.explanationTex,payload.tikzUrls)+'</div>';
    }
    html+='</div>';
  });
  document.getElementById('root').innerHTML=html;
  var btns=document.querySelectorAll('.option');
  for(var i=0;i<btns.length;i++){
    btns[i].addEventListener('click',function(){
      window.ReactNativeWebView.postMessage(JSON.stringify({type:'select',sectionId:this.getAttribute('data-sec'),optionIndex:Number(this.getAttribute('data-idx'))}));
    });
  }
  var imgs=document.querySelectorAll('img');
  for(var j=0;j<imgs.length;j++){
    if(!imgs[j].complete){
      imgs[j].addEventListener('load',postHeight);
      imgs[j].addEventListener('error',postHeight);
    }
  }
  requestAnimationFrame(postHeight);
}
window.__render=render;
`;

const PAGE_CSS = `
*{box-sizing:border-box}
body{margin:0;padding:4px 2px;font-family:-apple-system,Roboto,'Segoe UI',sans-serif;font-size:16px;line-height:1.55;color:#1c2420;background:transparent}
#root{overflow:hidden}
.section{margin-bottom:18px}
.badge{display:inline-block;background:#e3efe9;color:#0B6B4F;font-weight:700;font-size:13px;border-radius:8px;padding:2px 8px;margin-bottom:6px}
.prompt{white-space:normal;word-wrap:break-word;line-height:2.05;overflow-x:auto;-webkit-overflow-scrolling:touch}
.options{display:flex;flex-direction:column;gap:8px;margin-top:10px}
.option{display:flex;gap:8px;align-items:flex-start;text-align:left;width:100%;max-width:100%;min-width:0;background:#fff;border:1.5px solid #d8ded9;border-radius:10px;padding:10px 12px;font-size:15.5px;line-height:2.1;color:#1c2420;cursor:pointer}
.option .letter{font-weight:800;color:#0B6B4F;flex-shrink:0;margin-top:2px}
.option > span:last-child{min-width:0;max-width:100%;flex:1;overflow-x:auto;-webkit-overflow-scrolling:touch}
.option.selected{border-color:#0B6B4F;background:#e9f4ee}
.option.correct{border-color:#0B6B4F;background:#dff0e6}
.option.wrong{border-color:#c0392b;background:#fbeae8}
.explain{margin-top:10px;background:#f0f5f1;border-radius:10px;padding:10px 12px}
.explain-title{font-weight:800;color:#0B6B4F;margin-bottom:4px}
.tikz{text-align:center;margin:8px 0}
.tikz img{max-width:100%;height:auto}
.tikzload,.tikzfail{color:#777;font-size:14px;margin:8px 0}
.mdimg{max-width:100%;height:auto;display:block;margin:8px auto}
table.tab{border-collapse:collapse;margin:10px auto}
table.tab td{border:1px solid #b9c4bb;padding:6px 10px;text-align:center}
code.raw{background:#f3e9e9;border-radius:4px;padding:1px 4px;font-size:14px;word-break:break-all}
.katex{font-size:1.03em;padding-block:3px;display:inline-block}
.katex-display{overflow-x:auto;overflow-y:hidden;padding:4px 0}
`;

export function MathContent({ tex, sections, onSelectOption, autoHeight, style }: Props) {
  const webRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  // ready/height CỐ Ý không reset khi sections đổi (chuyển câu, chọn đáp án):
  // giữ chiều cao cũ tới khi WebView báo chiều cao mới và spinner chỉ hiện
  // lần đầu — reset về 120 mỗi lần đổi nội dung là nguyên nhân trắng/trống
  // một nhịp khi chuyển câu. Chỉ lần mount đầu mới dùng chiều cao 120.
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(120);
  const [tikzUrls, setTikzUrls] = useState<(string | null | undefined)[]>([]);

  const { prepared, codes } = useMemo(() => {
    const list: string[] = [];
    const raw: MathSection[] = sections ?? [{ id: 'main', tex: tex ?? '' }];
    const preparedSections = raw.map((sec) => ({
      ...sec,
      tex: extractTikz(sec.tex, list),
      options: sec.options?.map((o) => extractTikz(o, list)),
      explanationTex: sec.explanationTex ? extractTikz(sec.explanationTex, list) : undefined,
    }));
    return { prepared: preparedSections, codes: list };
  }, [tex, sections]);

  const [prevCodes, setPrevCodes] = useState<string[]>([]);
  if (prevCodes !== codes) {
    setPrevCodes(codes);
    setTikzUrls(codes.map((c) => (tikzCache.has(c) ? tikzCache.get(c) : undefined)));
  }
  useEffect(() => {
    let cancelled = false;
    codes.forEach((code, idx) => {
      if (tikzCache.has(code)) return;
      void fetchTikz(code).then((url) => {
        if (cancelled) return;
        setTikzUrls((prev) => {
          const next = [...prev];
          next[idx] = url;
          return next;
        });
      });
    });
    return () => {
      cancelled = true;
    };
  }, [codes]);

  const pushRender = useCallback(() => {
    if (!ready) return;
    // U+2028/U+2029 trong chuỗi JSON là ký tự xuống dòng hợp lệ với JSON
    // nhưng vỡ cú pháp JS khi nhúng thẳng vào injectJavaScript (engine cũ) —
    // escape thành \u2028/\u2029 trên chính chuỗi JSON trước khi inject.
    const payload = JSON.stringify({ sections: prepared, tikzUrls })
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    webRef.current?.injectJavaScript(`window.__render(${payload}); true;`);
  }, [ready, prepared, tikzUrls]);

  useEffect(pushRender, [pushRender]);

  const html = useMemo(
    () =>
      `<!DOCTYPE html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"/><style>${KATEX_CSS}${PAGE_CSS}</style></head><body><div id="root"></div><script>${KATEX_JS}</script><script>${RENDER_JS}</script></body></html>`,
    [],
  );

  const onMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type: string;
        height?: number;
        sectionId?: string;
        optionIndex?: number;
      };
      if (msg.type === 'height' && autoHeight && msg.height) {
        setHeight(Math.max(40, Math.ceil(msg.height) + 8));
      } else if (msg.type === 'select' && msg.sectionId !== undefined && msg.optionIndex !== undefined) {
        onSelectOption?.(msg.sectionId, msg.optionIndex);
      }
    } catch {
      // bỏ qua message lạ
    }
  };

  return (
    <View style={[styles.wrap, autoHeight ? { height } : styles.flex, style]}>
      {!ready ? (
        <View style={styles.loading}>
          <ActivityIndicator color={ACCENT} />
        </View>
      ) : null}
      <WebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://hocgihocdi.online' }}
        onLoadEnd={() => setReady(true)}
        onMessage={onMessage}
        scrollEnabled={!autoHeight}
        showsVerticalScrollIndicator={false}
        style={styles.web}
        // Nội dung chỉ là TeX từ máy chủ của app; chỉ cho điều hướng trong
        // trang trống, data: và chính máy chủ của app (baseUrl ở trên).
        onShouldStartLoadWithRequest={(req: { url: string }) =>
          req.url === 'about:blank' ||
          req.url.startsWith('data:') ||
          req.url === 'https://hocgihocdi.online' ||
          req.url.startsWith('https://hocgihocdi.online/')
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  flex: { flex: 1 },
  web: { flex: 1, backgroundColor: 'transparent' },
  loading: {
    position: 'absolute',
    top: 24,
    alignSelf: 'center',
    zIndex: 1,
  },
});
