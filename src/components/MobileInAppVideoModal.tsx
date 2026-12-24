import { useMemo, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import { resolveMediaUrl } from '../lib/api';
import { MobileInlineMathTitle } from './MobileInlineMathTitle';
import { ACCENT, Chip } from './ui';

const WebView = RNWebView as React.ComponentType<Record<string, unknown>>;

export type InAppVideoPayload = {
  title: string;
  subtitle?: string;
  url: string | null;
  url580?: string | null;
  url880?: string | null;
};

function extractYoutubeEmbed(url: string): string | null {
  const m =
    /youtu\.be\/([A-Za-z0-9_-]{11})/.exec(url) ||
    /youtube\.com\/(?:watch\?v=|embed\/|shorts\/)([A-Za-z0-9_-]{11})/.exec(url);
  return m ? `https://www.youtube.com/embed/${m[1]}?autoplay=1&playsinline=1&rel=0` : null;
}

export function MobileInAppVideoModal({
  item,
  onClose,
}: {
  item: InAppVideoPayload | null;
  onClose: () => void;
}) {
  const [casioModel, setCasioModel] = useState<'580' | '880'>('580');

  const activeRawUrl = useMemo(() => {
    if (!item) return null;
    if (item.url580 || item.url880) {
      if (casioModel === '880' && item.url880) return item.url880;
      return item.url580 ?? item.url880 ?? item.url;
    }
    return item.url;
  }, [item, casioModel]);

  const resolvedUrl = resolveMediaUrl(activeRawUrl);

  const playerHtml = useMemo(() => {
    if (!resolvedUrl) return '';
    const yt = extractYoutubeEmbed(resolvedUrl);
    if (yt) {
      return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/><style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}iframe{width:100%;height:100%;border:0}</style></head><body><iframe src="${yt}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe></body></html>`;
    }
    const safeSrc = resolvedUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/><style>
      *{box-sizing:border-box}
      html,body{margin:0;padding:0;background:#0b1220;color:#fff;font-family:-apple-system,Roboto,sans-serif;height:100%;display:flex;flex-direction:column}
      .stage{flex:1;display:flex;align-items:center;justify-content:center;background:#000;overflow:hidden}
      video{width:100%;max-height:100%;background:#000}
      .bar{display:flex;gap:8px;justify-content:center;align-items:center;padding:10px;background:#111827;border-top:1px solid #1f2937;flex-wrap:wrap}
      button{background:#1f2937;color:#e5e7eb;border:1px solid #374151;border-radius:999px;padding:6px 12px;font-size:13px;font-weight:700}
      button.on{background:#0B6B4F;border-color:#10b981;color:#fff}
    </style></head><body>
      <div class="stage">
        <video id="v" controls playsinline autoplay preload="metadata" src="${safeSrc}"></video>
      </div>
      <div class="bar">
        <span style="font-size:12px;opacity:0.75">Tốc độ:</span>
        <button onclick="setSpd(0.75,this)">0.75x</button>
        <button class="on" onclick="setSpd(1,this)">1x</button>
        <button onclick="setSpd(1.25,this)">1.25x</button>
        <button onclick="setSpd(1.5,this)">1.5x</button>
        <button onclick="setSpd(2,this)">2x</button>
      </div>
      <script>
        function setSpd(r,btn){
          var v=document.getElementById('v');
          if(v)v.playbackRate=r;
          var all=document.querySelectorAll('button');
          for(var i=0;i<all.length;i++)all[i].className='';
          btn.className='on';
        }
      </script>
    </body></html>`;
  }, [resolvedUrl]);

  return (
    <Modal visible={Boolean(item)} animationType="slide" onRequestClose={onClose}>
      <View style={styles.wrap}>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <MobileInlineMathTitle text={item?.title ?? ''} style={styles.title} numberOfLines={2} />
            {item?.subtitle ? (
              <MobileInlineMathTitle text={item.subtitle} style={styles.sub} numberOfLines={1} />
            ) : null}
          </View>
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeText}>Đóng ✕</Text>
          </Pressable>
        </View>

        {item?.url580 && item?.url880 ? (
          <View style={styles.modelRow}>
            <Chip
              label="🖩 Casio fx-580VN X"
              active={casioModel === '580'}
              onPress={() => setCasioModel('580')}
            />
            <Chip
              label="🖩 Casio fx-880BTG"
              active={casioModel === '880'}
              onPress={() => setCasioModel('880')}
            />
          </View>
        ) : null}

        <View style={styles.playerBox}>
          {resolvedUrl ? (
            <WebView
              key={resolvedUrl}
              originWhitelist={['*']}
              source={{ html: playerHtml, baseUrl: 'https://hocgihocdi.online' }}
              allowsFullscreenVideo
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              style={{ flex: 1, backgroundColor: '#000' }}
            />
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Video này chưa có đường dẫn tệp MP4.</Text>
            </View>
          )}
        </View>

        {resolvedUrl ? (
          <View style={styles.footer}>
            <Pressable
              style={styles.extBtn}
              onPress={() => {
                void Linking.openURL(resolvedUrl);
              }}
            >
              <Text style={styles.extText}>↗ Mở bằng trình phát ngoài</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#0b1220', paddingTop: 46 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1f2937',
  },
  title: { fontSize: 15, fontWeight: '800', color: '#f9fafb', lineHeight: 21 },
  sub: { fontSize: 12, color: '#9ca3af' },
  closeBtn: {
    backgroundColor: '#1f2937',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  closeText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  modelRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#111827',
  },
  playerBox: { flex: 1, backgroundColor: '#000' },
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { color: '#9ca3af', fontSize: 14, textAlign: 'center' },
  footer: {
    padding: 12,
    backgroundColor: '#111827',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#1f2937',
  },
  extBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ACCENT,
  },
  extText: { color: '#34d399', fontSize: 13, fontWeight: '700' },
});
