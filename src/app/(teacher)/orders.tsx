import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { Card, PrimaryButton, Screen, SectionTitle } from '../../components/ui';
import { MOBILE_COMMERCE_NOTICE, MOBILE_HIDE_COMMERCE } from '../../lib/api';

export default function TeacherOrdersScreen() {
  return (
    <Screen header>
      <SectionTitle>Quản lý quyền truy cập lớp học</SectionTitle>
      <Card>
        <Text style={styles.title}>
          {MOBILE_HIDE_COMMERCE
            ? 'Không hiển thị giao dịch trên ứng dụng di động'
            : 'Quản trị trên cổng Web'}
        </Text>
        <Text style={styles.body}>
          {MOBILE_COMMERCE_NOTICE} Thầy/cô quản lý danh sách học sinh trong lớp trực tiếp tại mục Lớp học.
        </Text>
        <PrimaryButton title="Quay lại" onPress={() => router.back()} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: '#1c2420' },
  body: { fontSize: 13.5, color: '#4b5563', lineHeight: 20, marginVertical: 6 },
});
