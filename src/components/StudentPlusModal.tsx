import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from './MobileInlineMathTitle';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
import {
  createStudentPlusOrder,
  getStudentPlusOrderStatus,
  getStudentPlusStatus,
  validatePromoCode,
  type CreateStudentPlusOrderResult,
  type StudentPlusStatus,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { ACCENT, PrimaryButton, errorMessage } from './ui';
import { VietQrBox } from './VietQrBox';

const WebView = RNWebView as React.ComponentType<Record<string, unknown>>;

function formatVnd(n: number): string {
  return `${Math.round(n).toLocaleString('vi-VN')}đ`;
}

function escapeHtmlAttr(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildSepayPostHtml(
  checkoutUrl: string,
  fields: Record<string, string | number>,
): string {
  const inputs = Object.entries(fields)
    .map(
      ([k, v]) =>
        `<input type="hidden" name="${escapeHtmlAttr(k)}" value="${escapeHtmlAttr(String(v))}" />`,
    )
    .join('\n');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="font-family:-apple-system,Roboto,sans-serif;display:flex;align-items:center;justify-content:center;min-height:90vh;color:#1c2420;background:#f8faf8;text-align:center;">
  <div>
    <p style="font-weight:700;font-size:15px;">Đang chuyển sang cổng thanh toán SePay…</p>
    <form id="sepayPgForm" action="${escapeHtmlAttr(checkoutUrl)}" method="POST">
      ${inputs}
      <noscript><button type="submit">Tiếp tục thanh toán</button></noscript>
    </form>
  </div>
  <script>setTimeout(function(){var f=document.getElementById('sepayPgForm');if(f)f.submit();},120);</script>
</body></html>`;
}

export function useStudentPlusStatus(enabled = true) {
  const { token, student } = useAuth();
  return useQuery({
    queryKey: ['studentPlusStatus', student?.id ?? 'guest', token ?? ''],
    queryFn: ({ signal }) => getStudentPlusStatus({ sessionToken: token ?? undefined }, signal),
    enabled: enabled && Boolean(token),
    staleTime: 20_000,
    retry: false,
  });
}

export function studentPlusBadgeInfo(status: StudentPlusStatus | undefined): {
  kind: 'plus' | 'upgrade' | 'hidden';
  text: string;
} {
  if (!status || !status.billingEnabled) return { kind: 'hidden', text: '' };
  if (status.isPlus) {
    if (status.source === 'enrolled_class') return { kind: 'plus', text: '✨ Plus Lớp học' };
    if (status.expiresAt && status.expiresAt > Date.now()) {
      const daysLeft = Math.max(1, Math.ceil((status.expiresAt - Date.now()) / 86_400_000));
      return { kind: 'plus', text: `✨ Plus · còn ${daysLeft} ngày` };
    }
    return { kind: 'plus', text: '✨ Học Tốt Plus' };
  }
  return { kind: 'upgrade', text: '⚡ Nâng cấp Plus' };
}

export function StudentPlusModal({
  visible,
  reason,
  onClose,
  onUpgraded,
}: {
  visible: boolean;
  reason?: string;
  onClose: () => void;
  onUpgraded?: () => void;
}) {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const statusQuery = useStudentPlusStatus(visible);
  const status = statusQuery.data;

  const [order, setOrder] = useState<CreateStudentPlusOrderResult | null>(null);
  const [paidDone, setPaidDone] = useState(false);
  const [sepayWebOpen, setSepayWebOpen] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoMsg, setPromoMsg] = useState('');
  const [promoErr, setPromoErr] = useState('');
  const [checkingSepay, setCheckingSepay] = useState(false);
  const sepayHandledRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setOrder(null);
      setPaidDone(false);
      setSepayWebOpen(false);
      setPromoErr('');
    }
  }, [visible]);

  const applyPromo = useMutation({
    mutationFn: (code: string) =>
      validatePromoCode({
        code,
        scope: 'student_plus',
        packageId: (status?.packages ?? []).find((p) => p.enabled)?.id,
      }),
    onSuccess: (res) => {
      if (res.valid && res.code) {
        setAppliedPromoCode(res.code);
        setPromoErr('');
        setPromoMsg(`✓ Đã áp mã ${res.code} (${res.label || 'ưu đãi'}).`);
      } else {
        setAppliedPromoCode('');
        setPromoMsg('');
        setPromoErr(res.reason || 'Mã ưu đãi không hợp lệ.');
      }
    },
    onError: (err) => {
      setAppliedPromoCode('');
      setPromoMsg('');
      setPromoErr(errorMessage(err));
    },
  });

  const createOrder = useMutation({
    mutationFn: (packageId: string) =>
      createStudentPlusOrder({
        sessionToken: token ?? undefined,
        packageId,
        promoCode: appliedPromoCode || undefined,
      }),
    onSuccess: (res) => {
      setOrder(res);
      setPaidDone(false);
    },
    onError: (err) => Alert.alert('Chưa tạo được đơn', errorMessage(err)),
  });

  const handlePaidDetected = async (days?: number) => {
    setPaidDone(true);
    setSepayWebOpen(false);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['studentPlusStatus'] }),
      queryClient.invalidateQueries({ queryKey: ['formulaHandbook'] }),
    ]);
    Alert.alert(
      'Đã kích hoạt Học Tốt Plus!',
      `Đã cộng +${days ?? ''} ngày Plus — mở khóa toàn bộ ngay lập tức.`,
    );
    onUpgraded?.();
  };

  // Kiểm tra trạng thái đơn tự động mỗi 3 giây
  useEffect(() => {
    if (!visible || !order || paidDone) return;
    let cancelled = false;
    const pollOnce = async () => {
      try {
        const res = await getStudentPlusOrderStatus({
          sessionToken: token ?? undefined,
          orderCode: order.orderCode,
        });
        if (!cancelled && res.found && res.status === 'paid') {
          await handlePaidDetected(res.durationDays);
        }
      } catch {
        // Thử lại nhịp sau
      }
    };
    const timer = setInterval(() => {
      void pollOnce();
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, order, paidDone, token]);

  const checkAfterSepayReturn = async (ord: CreateStudentPlusOrderResult) => {
    for (let i = 0; i < 4; i++) {
      try {
        const res = await getStudentPlusOrderStatus({
          sessionToken: token ?? undefined,
          orderCode: ord.orderCode,
        });
        if (res.found && res.status === 'paid') {
          await handlePaidDetected(res.durationDays);
          return;
        }
      } catch {
        // bỏ qua
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    Alert.alert(
      'Đang chờ xác nhận',
      `Hệ thống đang chờ SePay xác nhận đơn ${ord.orderCode} — em giữ màn hình vài giây nhé.`,
    );
  };

  const enabledPackages = (status?.packages ?? []).filter((p) => p.enabled);

  return (
    <>
      <Modal
        visible={visible}
        animationType="slide"
        transparent
        onRequestClose={onClose}
      >
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <View style={styles.headRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.kicker}>HỌC TỐT PLUS</Text>
                <Text style={styles.title}>Luyện đề &amp; lời giải không giới hạn</Text>
              </View>
              <Pressable onPress={onClose} hitSlop={8}>
                <Text style={styles.closeText}>Đóng</Text>
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.body}
            >
              {reason ? <Text style={styles.reasonBox}>{reason}</Text> : null}

              {paidDone ? (
                <View style={styles.doneBox}>
                  <View style={styles.doneCircle}>
                    <Text style={styles.doneTick}>✓</Text>
                  </View>
                  <Text style={styles.doneTitle}>Chúc mừng em đã lên Học Tốt Plus!</Text>
                  <Text style={styles.muted}>
                    Toàn bộ đề tự luyện, lời giải chi tiết, công thức 9+ &amp; Gia sư AI đã được mở khóa.
                  </Text>
                  <PrimaryButton title="Tiếp tục học ngay" onPress={onClose} />
                </View>
              ) : order ? (
                <View style={styles.checkoutWrap}>
                  <View style={styles.checkoutHead}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pkgTitle}>{order.packageLabel}</Text>
                      <Text style={styles.muted}>
                        +{order.durationDays} ngày Plus · {formatVnd(order.amountVnd)}
                      </Text>
                    </View>
                    <Pressable onPress={() => setOrder(null)} hitSlop={8}>
                      <Text style={styles.linkText}>← Đổi gói</Text>
                    </Pressable>
                  </View>

                  {order.sepayPgCheckout ? (
                    <PrimaryButton
                      title={`💳 Thanh toán ngay qua cổng SePay (${formatVnd(order.amountVnd)})`}
                      onPress={() => {
                        sepayHandledRef.current = false;
                        setSepayWebOpen(true);
                      }}
                    />
                  ) : null}

                  {order.qrPayload ? (
                    <View style={styles.qrCenter}>
                      <VietQrBox payload={order.qrPayload} size={186} />
                      <Text style={styles.mutedSmall}>Quét bằng app Ngân hàng bất kỳ</Text>
                    </View>
                  ) : null}

                  <View style={styles.bankBox}>
                    {order.bankName ? (
                      <Text style={styles.bankLine}>
                        Ngân hàng: <Text style={styles.bold}>{order.bankName}</Text>
                      </Text>
                    ) : null}
                    {order.accountHolder ? (
                      <Text style={styles.bankLine}>
                        Chủ TK: <Text style={styles.bold}>{order.accountHolder}</Text>
                      </Text>
                    ) : null}
                    {order.accountNumber ? (
                      <Text style={styles.bankLine}>
                        STK:{' '}
                        <Text style={styles.monoBold} selectable>
                          {order.accountNumber}
                        </Text>
                      </Text>
                    ) : null}
                    <Text style={styles.bankLine}>
                      Số tiền:{' '}
                      <Text style={[styles.bold, { color: ACCENT }]} selectable>
                        {formatVnd(order.amountVnd)}
                      </Text>
                    </Text>
                    <Text style={styles.bankLine}>
                      Nội dung CK:{' '}
                      <Text style={styles.orderCode} selectable>
                        {order.orderCode}
                      </Text>
                    </Text>
                  </View>

                  <Text style={styles.pollNote}>
                    {order.sepayConfigured
                      ? '⏳ Đang kiểm tra tự động mỗi 3 giây — chuyển khoản xong sẽ mở Plus ngay tại đây.'
                      : 'Sau khi chuyển khoản đúng mã đơn, quản trị viên sẽ xác nhận cộng ngày Plus.'}
                  </Text>
                  <Pressable
                    disabled={checkingSepay}
                    onPress={async () => {
                      setCheckingSepay(true);
                      try {
                        const res = await getStudentPlusOrderStatus({
                          sessionToken: token ?? undefined,
                          orderCode: order.orderCode,
                          checkSepayNow: true,
                        });
                        if (res.found && res.status === 'paid') {
                          await handlePaidDetected(res.durationDays);
                        } else {
                          Alert.alert(
                            'Chưa ghi nhận tiền vào',
                            'Nếu em vừa chuyển khoản, hãy đợi thêm 5–10 giây rồi bấm kiểm tra lại nhé.',
                          );
                        }
                      } catch (err) {
                        Alert.alert('Chưa đối soát được', errorMessage(err));
                      } finally {
                        setCheckingSepay(false);
                      }
                    }}
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: '#C5DDD1',
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ color: ACCENT, fontWeight: '700', fontSize: 13 }}>
                      {checkingSepay
                        ? 'Đang đối soát SePay…'
                        : '🔄 Kiểm tra lại — tiền đã vào chưa?'}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <View style={styles.perksBox}>
                    <Text style={styles.perkLine}>✓ Luyện không giới hạn mọi đề trong Thư viện</Text>
                    <Text style={styles.perkLine}>✓ Mở toàn bộ lời giải chi tiết từng câu</Text>
                    <Text style={styles.perkLine}>✓ Mở khóa Sổ tay Giải nhanh 9+ &amp; Tham số m</Text>
                    <Text style={styles.perkLine}>
                      ✓ Gia sư AI ({status?.limits.plusAiTurnsPerDay ?? 40} lượt/ngày) &amp; AI chấm bài ({status?.limits.plusEssayAiGradesPerDay ?? 10} lượt/ngày)
                    </Text>
                  </View>

                  <View style={{ gap: 6 }}>
                    <Text style={styles.mutedSmall}>
                      Mã ưu đãi / Mã giới thiệu của thầy cô (nếu có)
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TextInput
                        value={promoInput}
                        onChangeText={(val) => {
                          setPromoInput(val.toUpperCase());
                          if (appliedPromoCode) setAppliedPromoCode('');
                          if (promoErr) setPromoErr('');
                        }}
                        placeholder="VD: THAYDONG20"
                        autoCapitalize="characters"
                        style={{
                          flex: 1,
                          borderWidth: 1,
                          borderColor: '#D6DFDA',
                          borderRadius: 10,
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          fontSize: 14,
                          backgroundColor: '#fff',
                        }}
                      />
                      <Pressable
                        disabled={applyPromo.isPending || promoInput.trim().length < 3}
                        onPress={() => applyPromo.mutate(promoInput.trim())}
                        style={{
                          paddingHorizontal: 14,
                          justifyContent: 'center',
                          borderRadius: 10,
                          backgroundColor: '#EAF4EE',
                          opacity: applyPromo.isPending || promoInput.trim().length < 3 ? 0.5 : 1,
                        }}
                      >
                        <Text style={{ color: ACCENT, fontWeight: '700', fontSize: 13 }}>
                          {applyPromo.isPending ? 'Đang kiểm…' : 'Áp dụng'}
                        </Text>
                      </Pressable>
                    </View>
                    {promoMsg ? (
                      <Text style={{ color: '#15803D', fontSize: 12, fontWeight: '700' }}>
                        {promoMsg}
                      </Text>
                    ) : null}
                    {promoErr ? (
                      <Text style={{ color: '#B91C1C', fontSize: 12 }}>{promoErr}</Text>
                    ) : null}
                  </View>

                  {statusQuery.isPending ? (
                    <ActivityIndicator color={ACCENT} style={{ marginVertical: 16 }} />
                  ) : enabledPackages.length === 0 ? (
                    <Text style={styles.muted}>Chưa có gói Plus nào đang mở bán.</Text>
                  ) : (
                    <View style={styles.pkgList}>
                      {enabledPackages.map((pkg) => {
                        const perDay = Math.max(100, Math.round(pkg.amountVnd / Math.max(1, pkg.days)));
                        return (
                          <View key={pkg.id} style={styles.pkgCard}>
                            {pkg.badge ? <Text style={styles.pkgBadge}>{typeof pkg.badge === 'string' ? formatInlineTexForNativeText(pkg.badge) : pkg.badge}</Text> : null}
                            <View style={styles.pkgRow}>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.pkgTitle}>{pkg.label}</Text>
                                <Text style={styles.mutedSmall}>
                                  {pkg.days} ngày · ~{perDay.toLocaleString('vi-VN')}đ/ngày
                                </Text>
                              </View>
                              <Text style={styles.pkgPrice}>{formatVnd(pkg.amountVnd)}</Text>
                            </View>
                            <PrimaryButton
                              title={createOrder.isPending ? 'Đang tạo đơn…' : 'Chọn gói này'}
                              disabled={createOrder.isPending}
                              onPress={() => createOrder.mutate(pkg.id)}
                            />
                          </View>
                        );
                      })}
                    </View>
                  )}

                  <Text style={styles.mutedSmall}>
                    Mọi bài kiểm tra do giáo viên gửi link riêng luôn miễn phí 100%, không cần Plus.
                  </Text>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal WebView cổng thanh toán SePay PG */}
      <Modal
        visible={sepayWebOpen && Boolean(order?.sepayPgCheckout)}
        animationType="slide"
        onRequestClose={() => setSepayWebOpen(false)}
      >
        <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: 44 }}>
          <View style={styles.webHead}>
            <Text style={styles.title}>Cổng thanh toán SePay</Text>
            <Pressable onPress={() => setSepayWebOpen(false)} hitSlop={8}>
              <Text style={styles.closeText}>Đóng</Text>
            </Pressable>
          </View>
          {order?.sepayPgCheckout ? (
            <WebView
              originWhitelist={['*']}
              source={{
                html: buildSepayPostHtml(
                  order.sepayPgCheckout.checkoutUrl,
                  order.sepayPgCheckout.fields,
                ),
              }}
              onNavigationStateChange={(nav: { url?: string }) => {
                const u = nav?.url ?? '';
                if (!u || sepayHandledRef.current) return;
                if (u.includes('payment=success')) {
                  sepayHandledRef.current = true;
                  setSepayWebOpen(false);
                  void checkAfterSepayReturn(order);
                } else if (u.includes('payment=cancel')) {
                  sepayHandledRef.current = true;
                  setSepayWebOpen(false);
                  Alert.alert('Đã hủy thanh toán', `Đơn ${order.orderCode} chưa bị trừ tiền.`);
                } else if (u.includes('payment=error')) {
                  sepayHandledRef.current = true;
                  setSepayWebOpen(false);
                  Alert.alert(
                    'Thanh toán chưa thành công',
                    'Em có thể thử lại hoặc quét mã VietQR dự phòng bên dưới.',
                  );
                }
              }}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  card: {
    maxHeight: '90%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    gap: 10,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    color: '#b45309',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 17.5,
    fontWeight: '800',
    color: '#1c2420',
  },
  closeText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: ACCENT,
  },
  linkText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: ACCENT,
  },
  body: {
    gap: 12,
    paddingBottom: 24,
  },
  reasonBox: {
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fed7aa',
    borderRadius: 10,
    padding: 10,
    color: '#9a3412',
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  perksBox: {
    backgroundColor: '#f5f8f6',
    borderRadius: 12,
    padding: 12,
    gap: 5,
  },
  perkLine: {
    fontSize: 13.5,
    color: '#1c2420',
    lineHeight: 19,
  },
  pkgList: {
    gap: 10,
  },
  pkgCard: {
    backgroundColor: '#f9fbf9',
    borderWidth: 1.5,
    borderColor: '#d7e3dc',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  pkgBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#fef3c7',
    color: '#b45309',
    fontSize: 11.5,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pkgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pkgTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1c2420',
  },
  pkgPrice: {
    fontSize: 18,
    fontWeight: '800',
    color: ACCENT,
  },
  muted: {
    fontSize: 13.5,
    color: '#5a665e',
  },
  mutedSmall: {
    fontSize: 12.5,
    color: '#5a665e',
    lineHeight: 18,
  },
  checkoutWrap: {
    gap: 12,
  },
  checkoutHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e5ece8',
  },
  qrCenter: {
    alignItems: 'center',
    gap: 4,
  },
  bankBox: {
    backgroundColor: '#f7faf8',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d7e3dc',
    padding: 12,
    gap: 6,
  },
  bankLine: {
    fontSize: 13.5,
    color: '#1c2420',
  },
  bold: {
    fontWeight: '800',
  },
  monoBold: {
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  orderCode: {
    fontWeight: '800',
    color: '#b45309',
    letterSpacing: 0.5,
  },
  pollNote: {
    fontSize: 12.5,
    color: '#4d5b52',
    textAlign: 'center',
    lineHeight: 18,
  },
  doneBox: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  doneCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#dcfce7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTick: {
    fontSize: 26,
    fontWeight: '800',
    color: '#15803d',
  },
  doneTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1c2420',
  },
  webHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#dfe5df',
  },
});
