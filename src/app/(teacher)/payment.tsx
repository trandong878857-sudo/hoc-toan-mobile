import { useUnifiedMobileBackGuardV605 } from "../../lib/mobileNavigationGuardV605";
import { router } from 'expo-router'; import { StyleSheet, Text, BackHandler } from "react-native";
import { Card, PrimaryButton, Screen, SectionTitle } from '../../components/ui'; import { MOBILE_COMMERCE_NOTICE, MOBILE_HIDE_COMMERCE } from '../../lib/api';
export default function TeacherPaymentScreen() {
  void BackHandler;
  useUnifiedMobileBackGuardV605(); return (<Screen header>
      <SectionTitle>Đồng bộ tài khoản trường & lớp</SectionTitle>
      <Card>
        <Text style={styles.title}>
          {MOBILE_HIDE_COMMERCE ? 'Không hiển thị cấu hình thu phí trên ứng dụng di động'
            : 'Cấu hình trên cổng Web'}
        </Text>
        <Text style={styles.body}>{MOBILE_COMMERCE_NOTICE}</Text>
        <PrimaryButton title="Quay lại" onPress={() => router.back()} />
      </Card>
    </Screen>); }
const styles = StyleSheet.create({ title: { fontSize: 16, fontWeight: '800', color: '#1c2420' },
  body: { fontSize: 13.5, color: '#4b5563', lineHeight: 20, marginVertical: 6 }, });
