import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  EXAM_COUNTDOWN_2027_MOBILE,
  formatCountdownBadgeMobile,
  subscribeExamAlertMobile,
} from '../lib/todaySyncApi';
import { ACCENT, Card, Chip, PrimaryButton, errorMessage } from './ui';

type AlertExamKey = 'vact' | 'hsca' | 'sat' | 'thpt';

export function MobileExamCountdown2K9Card({
  studentGrade,
  defaultEmail,
  defaultName,
  sessionToken,
}: {
  studentGrade?: string | null;
  defaultEmail?: string | null;
  defaultName?: string | null;
  sessionToken?: string | null;
}) {
  const gradeNorm: '10' | '11' | '12' =
    studentGrade?.includes('10') ? '10' : studentGrade?.includes('11') ? '11' : '12';
  const [expanded, setExpanded] = useState<boolean>(gradeNorm === '12');
  const [alertOpen, setAlertOpen] = useState<boolean>(false);
  const [email, setEmail] = useState<string>(defaultEmail ?? '');
  const [selectedKeys, setSelectedKeys] = useState<AlertExamKey[]>(['vact', 'hsca', 'thpt']);
  const [consent, setConsent] = useState<boolean>(false);

  const toggleExamKey = (k: AlertExamKey) => {
    setSelectedKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  };

  const subscribeMut = useMutation({
    mutationFn: () =>
      subscribeExamAlertMobile({
        email: email.trim().toLowerCase(),
        studentName: defaultName ?? undefined,
        grade: gradeNorm,
        examKeys: selectedKeys,
        personalDataConsent: consent,
        sessionToken: sessionToken ?? undefined,
      }),
    onSuccess: () => {
      setAlertOpen(false);
      Alert.alert(
        'Đã đăng ký nhắc lịch thi 2027',
        'Hệ thống sẽ tự động gửi email ngay khi V-ACT, H-SCA, Digital SAT hoặc Tốt nghiệp THPT mở cổng đăng ký chính thức.',
      );
    },
    onError: (err) => {
      Alert.alert('Chưa đăng ký được', errorMessage(err));
    },
  });

  return (
    <Card>
      <Pressable style={styles.headerRow} onPress={() => setExpanded((v) => !v)}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.kicker}>LỊCH THI &amp; CỔNG ĐĂNG KÝ CHÍNH THỨC 2027</Text>
          <Text style={styles.title}>⏳ Đếm ngược 5 kỳ thi lớn (V-ACT · H-SCA · SAT · THPT)</Text>
        </View>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={ACCENT} />
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          {EXAM_COUNTDOWN_2027_MOBILE.map((item) => (
            <View key={item.id} style={styles.examRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.badgeLine}>
                  <Text style={styles.examShort}>{item.shortName}</Text>
                  <View style={[styles.daysPill, item.tentative && styles.daysPillTentative]}>
                    <Text style={[styles.daysText, item.tentative && styles.daysTextTentative]}>
                      {formatCountdownBadgeMobile(item.examDateIso)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.dateLine}>{item.examDateText}</Text>
                <Text style={styles.regLine}>{item.registrationWindowText}</Text>
              </View>
              <Pressable
                style={styles.portalBtn}
                onPress={() => {
                  void Linking.openURL(item.portalUrl).catch(() =>
                    Alert.alert('Không mở được trình duyệt', item.portalUrl),
                  );
                }}
              >
                <Text style={styles.portalBtnText}>Cổng ĐK ↗</Text>
              </Pressable>
            </View>
          ))}

          <Pressable style={styles.funnelToggle} onPress={() => setAlertOpen((v) => !v)}>
            <Ionicons name="notifications-outline" size={18} color="#1d4ed8" />
            <Text style={styles.funnelToggleText}>
              {alertOpen
                ? 'Thu gọn khung nhận Email nhắc mở cổng'
                : '📩 Nhận Email nhắc miễn phí ngay khi các trường mở cổng đăng ký'}
            </Text>
          </Pressable>

          {alertOpen ? (
            <View style={styles.funnelBox}>
              <Text style={styles.funnelLabel}>Chọn kỳ thi em muốn nhận thông báo mở cổng:</Text>
              <View style={styles.chipRow}>
                <Chip
                  label="V-ACT ĐHQG"
                  active={selectedKeys.includes('vact')}
                  onPress={() => toggleExamKey('vact')}
                />
                <Chip
                  label="H-SCA ĐHSP"
                  active={selectedKeys.includes('hsca')}
                  onPress={() => toggleExamKey('hsca')}
                />
                <Chip
                  label="Digital SAT"
                  active={selectedKeys.includes('sat')}
                  onPress={() => toggleExamKey('sat')}
                />
                <Chip
                  label="Tốt nghiệp THPT"
                  active={selectedKeys.includes('thpt')}
                  onPress={() => toggleExamKey('thpt')}
                />
              </View>

              <TextInput
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="Nhập email nhận lịch mở cổng (vd: em2k9@gmail.com)"
                placeholderTextColor="#9aa39c"
                style={styles.emailInput}
              />

              <Pressable style={styles.consentRow} onPress={() => setConsent((v) => !v)}>
                <Ionicons
                  name={consent ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={consent ? ACCENT : '#6b7280'}
                />
                <Text style={styles.consentText}>
                  Em đồng ý nhận email thông báo lịch mở cổng thi từ Học Gì Học Đi theo Chính sách bảo vệ dữ liệu cá nhân (có nút hủy nhận thư 1 chạm bất kỳ lúc nào).
                </Text>
              </Pressable>

              <PrimaryButton
                title={subscribeMut.isPending ? 'Đang đăng ký…' : 'Đăng ký nhắc lịch miễn phí'}
                disabled={
                  subscribeMut.isPending ||
                  !consent ||
                  selectedKeys.length === 0 ||
                  !email.trim().includes('@')
                }
                onPress={() => subscribeMut.mutate()}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kicker: { fontSize: 11, fontWeight: '800', color: ACCENT, letterSpacing: 0.4 },
  title: { fontSize: 15, fontWeight: '800', color: '#1c2420' },
  body: { marginTop: 10, gap: 10 },
  examRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F7FAF8',
    borderWidth: 1,
    borderColor: '#dfe5df',
  },
  badgeLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  examShort: { fontSize: 14, fontWeight: '800', color: '#1c2420' },
  daysPill: {
    backgroundColor: '#e6f4ef',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  daysPillTentative: { backgroundColor: '#fef3c7' },
  daysText: { fontSize: 11, fontWeight: '800', color: ACCENT },
  daysTextTentative: { color: '#b45309' },
  dateLine: { fontSize: 13, fontWeight: '600', color: '#33413a' },
  regLine: { fontSize: 12, color: '#5a665e' },
  portalBtn: {
    borderWidth: 1,
    borderColor: ACCENT,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#fff',
  },
  portalBtnText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  funnelToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  funnelToggleText: { flex: 1, fontSize: 13, fontWeight: '700', color: '#1d4ed8' },
  funnelBox: {
    gap: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  funnelLabel: { fontSize: 13, fontWeight: '700', color: '#1c2420' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  emailInput: {
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1c2420',
    backgroundColor: '#fff',
  },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  consentText: { flex: 1, fontSize: 12, color: '#4b5563', lineHeight: 17 },
});
