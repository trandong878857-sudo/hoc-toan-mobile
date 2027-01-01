import { Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MobileClassroomQrSheetViewV54 } from '../../components/MobileMinistryQrAndOmrV54';
import { ACCENT } from '../../components/PrimaryButton';
import { useAuth } from '../../lib/auth';

export default function PublicClassroomQrSheetScreenV54() {
  const params = useLocalSearchParams<{ code?: string; name?: string; email?: string }>();
  const { student } = useAuth();
  const code = typeof params.code === 'string' ? params.code : '';
  const defaultName = (typeof params.name === 'string' && params.name) || student?.name || '';
  const defaultEmail = (typeof params.email === 'string' && params.email) || student?.email || '';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F4F5F3' }} edges={['bottom']}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Phiếu QR Bộ GD&ĐT & Chấm Điểm',
          headerTintColor: ACCENT,
          headerStyle: { backgroundColor: '#F4F5F3' },
          headerTitleStyle: { fontWeight: '700' },
        }}
      />
      <MobileClassroomQrSheetViewV54
        initialCode={code}
        defaultStudentName={defaultName}
        defaultStudentEmail={defaultEmail}
      />
    </SafeAreaView>
  );
}
