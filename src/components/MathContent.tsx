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

const VI_DIACRITIC_RE = /[\u00C0-\u024F\u1E00-\u1EFF]/;
const FORMULA_MATH_FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'log', 'ln', 'lim', 'max', 'min', 'mod', 'exp', 'det',
]);

const ESCAPED_NL_RE =
  /(^|[^\\])\\n(?!(?:eq|e|eg|ewline|i|otin|ot|u|abla|atural|exists|geq(?:slant)?|gtr|leq(?:slant)?|less|mid|parallel|prec(?:eq)?|shortmid|shortparallel|sim|subseteqq?|succ(?:eq)?|supseteqq?|triangleleft(?:eq)?|triangleright(?:eq)?|vdash|vDash|Vdash|VDash|leftarrow|rightarrow|leftrightarrow|Leftarrow|Rightarrow|Leftrightarrow|ormalsize|oindent|onumber|otag|ewcommand|ewcount|ewdimen|ewlength|ewpage|ode|um|warrow|earrow|ull|umberwithin)(?![A-Za-z]))/g;

/**
 * Chuẩn hóa chuỗi literal `\n` / `\r\n` (escaped newline từ JSON/AI) thành ký tự xuống dòng thật
 * TRƯỚC KHI tách biểu thức KaTeX. Bảo toàn mọi lệnh LaTeX bắt đầu bằng `\n`
 * như `\neq`, `\nu`, `\nabla`, `\notin`, `\newline`, `\ni`, `\neg`, `\natural`,...
 */
export function normalizeEscapedNewlines(raw: string): string {
  let s = String(raw ?? '').replace(/\r\n?/g, '\n').replace(/\\r\\n/g, '\n');
  let prev = '';
  while (s !== prev) {
    prev = s;
    s = s.replace(ESCAPED_NL_RE, '$1\n');
  }
  return s;
}

/**
 * Làm sạch chuỗi tiêu đề có dính mã LaTeX (`\vec{u}`, `\lim`, `$x^2$`, ...)
 * để hiển thị gọn đẹp trên các thành phần `<Text>` thuần của React Native.
 */
export function formatMathPlainLabel(raw: string | null | undefined): string {
  const base = normalizeEscapedNewlines(String(raw ?? '')).trim();
  if (!base) return '';
  let out = base
    .replace(/\$\$/g, '')
    .replace(/(^|[^\\])\$/g, '$1')
    .replace(/\\\$/g, '$')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^{}]*)\}/g, '$1')
    .replace(/\\operatorname\{([^{}]*)\}/g, '$1')
    .replace(/\\textbf\{([^{}]*)\}/g, '$1')
    .replace(/\\textit\{([^{}]*)\}/g, '$1')
    .replace(/\\mathbb\{R\}/g, 'ℝ')
    .replace(/\\mathbb\{N\}/g, 'ℕ')
    .replace(/\\mathbb\{Z\}/g, 'ℤ')
    .replace(/\\mathbb\{Q\}/g, 'ℚ')
    .replace(/\\mathbb\{C\}/g, 'ℂ')
    .replace(/\\vec\{([A-Za-z])\}/g, '$1\u20D7')
    .replace(/\\vec\{([^{}]+)\}/g, 'vectơ $1')
    .replace(/\\overrightarrow\{([^{}]+)\}/g, 'vectơ $1')
    .replace(/\\lim(?:\s*\\limits)?(?![A-Za-z])/g, 'lim')
    .replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\sigma_x/g, 'σx')
    .replace(/\\bar\{x\}/g, 'x̄')
    .replace(/\\cdot(?![A-Za-z])/g, '·')
    .replace(/\\times(?![A-Za-z])/g, '×')
    .replace(/\\div(?![A-Za-z])/g, '÷')
    .replace(/\\le(?![A-Za-z])/g, '≤')
    .replace(/\\ge(?![A-Za-z])/g, '≥')
    .replace(/\\ne(?![A-Za-z])/g, '≠')
    .replace(/\\pm(?![A-Za-z])/g, '±')
    .replace(/\\infty(?![A-Za-z])/g, '∞')
    .replace(/\\pi(?![A-Za-z])/g, 'π')
    .replace(/\\alpha(?![A-Za-z])/g, 'α')
    .replace(/\\beta(?![A-Za-z])/g, 'β')
    .replace(/\\Delta(?![A-Za-z])/g, 'Δ')
    .replace(/\\Leftrightarrow(?![A-Za-z])/g, '⇔')
    .replace(/\\Rightarrow(?![A-Za-z])/g, '⇒')
    .replace(/\\(?:long)?rightarrow(?![A-Za-z])|\\to(?![A-Za-z])/g, '→')
    .replace(/\\(?:left|right)(?![A-Za-z])\s*[.|]?/g, '')
    .replace(/\\(?:q?quad)(?![A-Za-z])/g, ' ')
    .replace(/\\l?dots(?![A-Za-z])/g, '…')
    .replace(/\\([&%_#])/g, '$1')
    .replace(/\^2(?![0-9])/g, '²')
    .replace(/\^3(?![0-9])/g, '³')
    .replace(/\{([^{}]+)\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

/**
 * Chuẩn hóa chuỗi "Công thức cần nhớ" (`formulaSummaryTex`):
 * Nếu một dòng công thức chỉ bọc `$` một phần
 * (vd: `u_n = u_1 + (n-1)d = 2 + 3(n-1) = 3n - 1 \quad $(n \in \mathbb{N}^*)$`)
 * hoặc để trần hoàn toàn mà không có chữ tiếng Việt bên ngoài `\text{...}`,
 * tự động gộp và bọc trọn `$...$` để KaTeX vẽ liền mạch 100%.
 */
export function normalizeFormulaSummaryTex(raw: string): string {
  const trimmed = normalizeEscapedNewlines(String(raw ?? '')).trim();
  if (!trimmed) return '';
  return trimmed
    .split('\n')
    .map((line) => {
      const s = line.trim();
      if (!s) return '';
      if (/^Mẹo\s*:/i.test(s)) return s;
      const withoutTextCmd = s.replace(/\\text\{[^{}]*\}/g, '');
      if (VI_DIACRITIC_RE.test(withoutTextCmd)) return s;
      const withoutCommands = withoutTextCmd.replace(/\\[A-Za-z]+/g, ' ');
      const plainWords = withoutCommands.match(/[A-Za-z]{2,}/g) ?? [];
      const hasProseWord = plainWords.some((w) => !FORMULA_MATH_FUNCS.has(w.toLowerCase()));
      if (hasProseWord) return s;
      const hasMath = /[_^=\\]/.test(s);
      if (!hasMath) return s;
      const stripped = s.replace(/^\$\$?|\$\$?$/g, '').replace(/\$/g, '').trim();
      return stripped ? `$${stripped}$` : s;
    })
    .filter(Boolean)
    .join('\n');
}

// JS chạy trong WebView: tách đoạn TeX và vẽ bằng KaTeX.
// Ảnh trong nội dung có thể là đường dẫn tương đối /media/... của máy chủ:
// đổi thành URL tuyệt đối trước khi chèn vào HTML.
export const RENDER_JS = String.raw`
function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
var ESCAPED_NL_RE=/(^|[^\\])\\n(?!(?:eq|e|eg|ewline|i|otin|ot|u|abla|atural|exists|geq(?:slant)?|gtr|leq(?:slant)?|less|mid|parallel|prec(?:eq)?|shortmid|shortparallel|sim|subseteqq?|succ(?:eq)?|supseteqq?|triangleleft(?:eq)?|triangleright(?:eq)?|vdash|vDash|Vdash|VDash|leftarrow|rightarrow|leftrightarrow|Leftarrow|Rightarrow|Leftrightarrow|ormalsize|oindent|onumber|otag|ewcommand|ewcount|ewdimen|ewlength|ewpage|ode|um|warrow|earrow|ull|umberwithin)(?![A-Za-z]))/g;
function normalizeEscapedNewlines(raw){
  var s=String(raw||'').replace(/\r\n?/g,'\n').replace(/\\r\\n/g,'\n');
  var prev='';
  while(s!==prev){
    prev=s;
    s=s.replace(ESCAPED_NL_RE,'$1\n');
  }
  return s;
}
function mediaUrl(u){var dm=/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,60})/.exec(u||'')||/[?&]id=([A-Za-z0-9_-]{20,60})/.exec(u||'');if(dm&&(u||'').indexOf('drive.google.com')>=0)return 'https://hocgihocdi.online/api/media/drive-mp4/'+dm[1];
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
function sanitizeMathForKatex(raw){
  var out=normalizeEscapedNewlines(raw)
    .replace(ESCAPED_NL_RE,'$1 ')
    .replace(/\u2022/g,' \\cdot ')
    .replace(/\u00d7/g,' \\times ')
    .replace(/\u00f7/g,' \\div ')
    .replace(/\u2264/g,' \\le ')
    .replace(/\u2265/g,' \\ge ')
    .replace(/\u2260/g,' \\ne ')
    .replace(/\u00b1/g,' \\pm ')
    .replace(/\u221e/g,' \\infty ')
    .replace(/\u2192/g,' \\to ')
    .replace(/\u21d2/g,' \\Rightarrow ')
    .replace(/\u21d4/g,' \\Leftrightarrow ')
    .replace(/\u2212/g,'-')
    .replace(/(^|[^\\A-Za-z])left\.\s*(?=\\)/g,'$1\\left.')
    .replace(/\\text\{([^{}]*)\}/g,function(_m,inner){return '\\text{'+inner.replace(/#/g,'\\#')+'}';});
  var lc=(out.match(/\\left(?![A-Za-z])/g)||[]).length;
  var rc=(out.match(/\\right(?![A-Za-z])/g)||[]).length;
  if(rc>lc){out=new Array(rc-lc+1).join('\\left.')+out;}
  else if(lc>rc){out=out+new Array(lc-rc+1).join('\\right.');}
  return out;
}
function katexHtml(tex,display){
  // Giới hạn: phần x tiến tới phải nằm DƯỚI chữ lim, kể cả công thức inline
  // (mặc định KaTeX đặt lệch sang phải như số mũ). Chèn \\limits ngay sau
  // \\lim khi chưa có; (?![a-zA-Z]) loại trừ \\limsup/\\liminf (lệnh khác),
  // (?!\s*\\limits...) tránh nhân đôi khi đã có \\limits (kể cả cách khoảng
  // trắng). Khoảng trắng sau \\lim được giữ nguyên: \\lim \\limits không đổi,
  // \\lim _{x} thành \\lim\\limits _{x} (KaTeX vẫn hiểu).
  var t=sanitizeMathForKatex(tex).replace(/\\lim(?![a-zA-Z])(?:\s*\\nolimits(?![a-zA-Z]))?(?!\s*\\limits(?![a-zA-Z]))/g,'\\lim\\limits');
  try{return katex.renderToString(t,{displayMode:!!display,throwOnError:false,errorColor:'#b45309',strict:'ignore',trust:false});}
  catch(e){return '<code class="raw">'+esc(tex)+'</code>';}
}
var VN_STOP_RE=/(?:^|\s)(?:và|hoặc|với\s+mọi|với|của|trên|trong|tại|khi|nên|thì|là|cắt|chéo\s+nhau|song\s+song|vuông\s+góc|khoảng|đoạn|hàm\s+số|đồ\s+thị|phương\s+trình|giá\s+trị|điểm|đường\s+thẳng|mặt\s+phẳng|thuộc|bằng|lớn\s+hơn|nhỏ\s+hơn|nhất|cho|có|không|để|biết|tìm|tính)(?=\s|$|[.,;:?!])/i;
var VI_DIACRITIC_RE=/[\u00C0-\u024F\u1E00-\u1EFF]/;
var MATH_FUNC_WORDS={sin:1,cos:1,tan:1,cot:1,sec:1,csc:1,log:1,ln:1,lim:1,max:1,min:1,mod:1,exp:1,det:1,arcsin:1,arccos:1,arctan:1};
function isEscapedAt(s,idx){
  var b=0;for(var k=idx-1;k>=0&&s[k]==='\\';k--)b++;
  return b%2===1;
}
function cleanStrayTeXSpacing(s){
  return String(s||'')
    .replace(/\\qquad\b/g,'\u2001')
    .replace(/\\quad\b/g,'\u2000')
    .replace(/\\ldots\b/g,'…')
    .replace(/\\dots\b/g,'…')
    .replace(/\\&/g,'&')
    .replace(/\\%/g,'%')
    .replace(/\\_/g,'_')
    .replace(/\\#/g,'#')
    .replace(/\\\$/g,'$')
    .replace(/~+/g,function(m,off,str){return off>0&&str[off-1]==='/'?m:new Array(m.length+1).join(' ');})
    .replace(/\s{2,}/g,' ');
}
function balanceDollars(raw){
  return String(raw||'').split('\n').map(function(line){
    var pos=[];
    for(var i=0;i<line.length;i++){
      if(line[i]!=='$')continue;
      if(isEscapedAt(line,i))continue;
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
function readMathTokenForward(value,pos){
  var n=value.length;
  if(pos>=n)return -1;
  var ch=value[pos];
  if(ch==='\\'){
    var beginEnv=/^\\begin\{([A-Za-z*]+)\}/.exec(value.slice(pos));
    if(beginEnv&&beginEnv[1]){
      var endTag='\\end{'+beginEnv[1]+'}';
      var endIdx=value.indexOf(endTag,pos+beginEnv[0].length);
      if(endIdx>=0)return endIdx+endTag.length;
    }
    var cmdM=/^\\(?:[A-Za-z]+|[,;:! {}|])/.exec(value.slice(pos));
    if(!cmdM)return -1;
    var cmd=cmdM[0];
    if(/^\\(?:textbf|textit|emph|newline|dots|ldots)$/.test(cmd))return -1;
    var end=pos+cmd.length;
    if(/^\\(?:left|right|middle|big|Big|bigg|Bigg|bigl|bigr|Bigl|Bigr|biggl|biggr|Biggl|Biggr)$/.test(cmd)){
      var dl=end;
      while(dl<n&&value[dl]===' ')dl++;
      var dm=/^(?:\\(?:[{}|]|[A-Za-z]+)|[.|()[\]<>\/\\])/.exec(value.slice(dl));
      if(dm)end=dl+dm[0].length;
    }
    if(end<n&&value[end]==='['){
      var cb=value.indexOf(']',end+1);
      if(cb>end&&cb-end<=24)end=cb+1;
    }
    while(end<n&&value[end]==='{'){
      var depth=0,i=end;
      while(i<n){
        if(value[i]==='{'&&!isEscapedAt(value,i))depth++;
        else if(value[i]==='}'&&!isEscapedAt(value,i)){depth--;if(depth===0){i++;break;}}
        i++;
      }
      if(depth!==0)break;
      end=i;
    }
    return end;
  }
  if(ch==='{'){
    var d=0,j=pos;
    while(j<n){
      if(value[j]==='{'&&!isEscapedAt(value,j))d++;
      else if(value[j]==='}'&&!isEscapedAt(value,j)){d--;if(d===0)return j+1;}
      j++;
    }
    return -1;
  }
  if(ch==='_'||ch==='^'){
    if(pos+1>=n)return -1;
    if(value[pos+1]==='{')return readMathTokenForward(value,pos+1);
    var sub=/^[A-Za-z0-9*+-]/.exec(value.slice(pos+1));
    return sub?pos+1+sub[0].length:-1;
  }
  if(/[0-9]/.test(ch)){
    var nm=/^\d+(?:[.,]\d+)?/.exec(value.slice(pos));
    return nm?pos+nm[0].length:pos+1;
  }
  if(/[A-Za-z]/.test(ch)){
    if(/^(?:https?|mailto):/i.test(value.slice(pos)))return -1;
    var wm=/^[A-Za-z]+/.exec(value.slice(pos));
    var word=wm?wm[0]:'';
    var afterWord=pos+word.length;
    var nextCh=value[afterWord]||'';
    if(VI_DIACRITIC_RE.test(nextCh))return -1;
    if(word.length===1)return afterWord;
    if(MATH_FUNC_WORDS[word.toLowerCase()])return afterWord;
    if(word.length<=2&&(nextCh==='_'||nextCh==='^'))return afterWord;
    return -1;
  }
  if(/[=+\-*/<>()[\]|!]/.test(ch))return pos+1;
  return -1;
}
function hasStrongMathSignal(cand){
  if(/\\[A-Za-z]+/.test(cand)){
    var noSpace=cand.replace(/\\(?:q?quad|l?dots)\b/g,'').trim();
    if(!noSpace)return false;
    return true;
  }
  if(/[A-Za-z0-9)\]}][_^](?:\{[^{}]+\}|[A-Za-z0-9*+-])/.test(cand))return true;
  if(/=/.test(cand)){
    var sides=cand.split('=').map(function(x){return x.trim();});
    if(sides.length>=2&&sides.every(function(x){return x.length>0&&/[A-Za-z0-9]/.test(x);}))return true;
  }
  return false;
}
function trimUnbalancedBoundaryParens(text){
  var start=0,end=text.length;
  while(end>start){
    var sl=text.slice(start,end);
    var tr=/(\s*\\q?quad\s*)+$/.exec(sl);
    if(tr){end-=tr[0].length;continue;}
    if(/[.,;:?!\s]$/.test(sl)&&!/\\(?:left|right)\s*\.$/.test(sl)){end--;continue;}
    break;
  }
  while(start<end){
    var sl2=text.slice(start,end);
    var ld=/^(\s*\\q?quad\s*)+/.exec(sl2);
    if(ld){start+=ld[0].length;continue;}
    if(/^\s/.test(sl2)){start++;continue;}
    break;
  }
  var open=0,minOpen=0;
  for(var i=start;i<end;i++){
    if(text[i]==='(')open++;
    else if(text[i]===')'){open--;if(open<minOpen)minOpen=open;}
  }
  while(minOpen<0&&end>start&&text[end-1]===')'){end--;minOpen++;open++;}
  while(open>0&&start<end&&text[start]==='('){start++;open--;}
  return {lead:text.slice(0,start),core:text.slice(start,end),trail:text.slice(end)};
}
function escapeTextWithBreaks(t){
  return esc(cleanStrayTeXSpacing(t)).replace(/\n/g,'<br/>');
}
function renderPlainChunkHtml(value){
  if(!value)return '';
  if(value.indexOf('\\')<0&&!/[_^=]/.test(value))return escapeTextWithBreaks(value);
  var out='',textBuf='',cursor=0,n=value.length;
  function flushText(){if(textBuf){out+=escapeTextWithBreaks(textBuf);textBuf='';}}
  while(cursor<n){
    if(/^(?:https?|mailto):\/\//i.test(value.slice(cursor))){
      var urlEnd=cursor;
      while(urlEnd<n&&!/\s/.test(value[urlEnd]))urlEnd++;
      textBuf+=value.slice(cursor,urlEnd);
      cursor=urlEnd;continue;
    }
    if(value[cursor]==='\\'){
      var escM=/^\\(?:[&%_#$]|l?dots\b)/.exec(value.slice(cursor));
      if(escM){
        textBuf+=escM[0];
        cursor+=escM[0].length;continue;
      }
    }
    var firstEnd=readMathTokenForward(value,cursor);
    var prevChar=cursor>0?value[cursor-1]:' ';
    var atBoundary=cursor===0||!/[A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF]/.test(prevChar);
    if(firstEnd>cursor&&atBoundary){
      var end=firstEnd;
      while(end<n){
        var probe=end;
        while(probe<n&&value[probe]===' ')probe++;
        if(probe<n&&(value[probe]===','||value[probe]===';')){
          var probe2=probe+1;
          while(probe2<n&&value[probe2]===' ')probe2++;
          var nextTok2=readMathTokenForward(value,probe2);
          if(nextTok2>probe2){end=nextTok2;continue;}
        }
        var nextTok=readMathTokenForward(value,probe);
        if(nextTok>probe){end=nextTok;continue;}
        break;
      }
      var rawSlice=value.slice(cursor,end);
      var trimmed=trimUnbalancedBoundaryParens(rawSlice);
      if(trimmed.core&&hasStrongMathSignal(trimmed.core)){
        if(trimmed.lead)textBuf+=trimmed.lead;
        flushText();
        out+=katexHtml(trimmed.core,trimmed.core.indexOf('\\begin')>=0);
        if(trimmed.trail)textBuf+=trimmed.trail;
        cursor=end;continue;
      }
    }
    textBuf+=value[cursor];
    cursor++;
  }
  flushText();
  return out;
}
function inlineHtml(s){
  s=balanceDollars(normalizeEscapedNewlines(s));
  var out='',plainBuf='',i=0;
  function flushPlain(){if(plainBuf){out+=renderPlainChunkHtml(plainBuf);plainBuf='';}}
  while(i<s.length){
    var rest=s.slice(i);
    var m;
    if((m=/^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(rest))){
      flushPlain();
      out+='<img class="mdimg" src="'+esc(mediaUrl(m[2]))+'" alt="'+esc(m[1])+'"/>';i+=m[0].length;continue;
    }
    if(rest.indexOf('$$')===0&&!isEscapedAt(s,i)){var e=s.indexOf('$$',i+2);if(e>0){flushPlain();out+=katexHtml(s.slice(i+2,e),true);i=e+2;continue;}}
    if(rest.indexOf('\\[')===0){var e2=s.indexOf('\\]',i+2);if(e2>0){flushPlain();out+=katexHtml(s.slice(i+2,e2),true);i=e2+2;continue;}}
    if(rest.indexOf('\\(')===0){var e3=s.indexOf('\\)',i+2);if(e3>0){flushPlain();out+=katexHtml(s.slice(i+2,e3),false);i=e3+2;continue;}}
    if(s[i]==='$'&&!isEscapedAt(s,i)){var e4=s.indexOf('$',i+1);while(e4>0&&isEscapedAt(s,e4))e4=s.indexOf('$',e4+1);if(e4>i+1){flushPlain();out+=katexHtml(s.slice(i+1,e4),false);i=e4+1;continue;}}
    if((m=/^\\(textbf|textit|emph)\{/.exec(rest))){
      var depth=0,end=-1;
      for(var p=m[0].length-1;p<rest.length;p++){if(rest[p]==='{')depth++;else if(rest[p]==='}'){depth--;if(depth===0){end=p;break;}}}
      if(end>0){
        flushPlain();
        var inner=inlineHtml(rest.slice(m[0].length,end));
        out+=m[1]==='textbf'?'<strong>'+inner+'</strong>':'<em>'+inner+'</em>';
        i+=end+1;continue;
      }
    }
    if(rest.indexOf('\\\\')===0){flushPlain();out+='<br/>';i+=2;continue;}
    if((m=/^\*\*([^*]+)\*\*/.exec(rest))){flushPlain();out+='<strong>'+inlineHtml(m[1])+'</strong>';i+=m[0].length;continue;}
    if((m=/^\*([^*]+)\*/.exec(rest))){flushPlain();out+='<em>'+inlineHtml(m[1])+'</em>';i+=m[0].length;continue;}
    if((m=/^\x60([^\x60]+)\x60/.exec(rest))){flushPlain();out+='<code>'+esc(m[1])+'</code>';i+=m[0].length;continue;}
    plainBuf+=s[i];i++;
  }
  flushPlain();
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
  var s=stripDapAn(normalizeEscapedNewlines(tex||''));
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
    if(sec.badge)html+='<div class="badge">'+inlineHtml(sec.badge)+'</div>';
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
#root{overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;max-width:100%}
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
.katex{font-size:1.03em;padding-block:3px;display:inline-block;max-width:100%}
.katex-display{max-width:100%;overflow-x:auto;overflow-y:hidden;padding:4px 0;line-height:1.65}
.katex-error{background:#fef3c7 !important;color:#92400e !important;padding:1px 4px;border-radius:4px}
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
      tex: extractTikz(normalizeEscapedNewlines(sec.tex), list),
      options: sec.options?.map((o) => extractTikz(normalizeEscapedNewlines(o), list)),
      explanationTex: sec.explanationTex
        ? extractTikz(normalizeEscapedNewlines(sec.explanationTex), list)
        : undefined,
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
