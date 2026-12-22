import { useQueryClient } from '@tanstack/react-query';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useMobileBankVideoFilter, type MobileBankVideoFilter } from '../lib/todaySyncApi';
import { Chip } from './ui';

const OPTIONS: Array<{ key: MobileBankVideoFilter; label: string }> = [
  { key: 'all', label: 'Tất cả câu' },
  { key: 'with', label: '🎬 Đã gắn video giải' },
  { key: 'without', label: 'Chưa gắn video' },
];

export function MobileBankVideoFilterBar() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useMobileBankVideoFilter();

  const handleSelect = (next: MobileBankVideoFilter) => {
    setFilter(next);
    void queryClient.invalidateQueries({
      predicate: (q) => {
        const d = q.state.data as { questions?: unknown; totals?: unknown } | undefined;
        return Boolean(d && Array.isArray(d.questions) && d.totals);
      },
    });
  };

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.row}>
        {OPTIONS.map((opt) => (
          <Chip
            key={opt.key}
            label={opt.label}
            active={filter === opt.key}
            onPress={() => handleSelect(opt.key)}
          />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
