import { useQueryClient } from '@tanstack/react-query';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  MOBILE_LIBRARY_GRADE_OPTIONS,
  MOBILE_LIBRARY_SORT_OPTIONS,
  applyMobileLibraryPrefsToResponse,
  useMobileLibraryPrefs,
  type CachedExamLibraryListResponse,
  type MobileExamLibraryGradeFilter,
  type MobileExamLibrarySortMode,
} from '../lib/todaySyncApi';
import { Chip } from './ui';

export function MobileLibrarySortFilterBar({
  gradeFilter: controlledGrade,
  onChangeGrade,
  sortBy: controlledSort,
  onChangeSort,
  totalMatched,
}: {
  gradeFilter?: MobileExamLibraryGradeFilter;
  onChangeGrade?: (next: MobileExamLibraryGradeFilter) => void;
  sortBy?: MobileExamLibrarySortMode;
  onChangeSort?: (next: MobileExamLibrarySortMode) => void;
  totalMatched?: number;
} = {}) {
  const queryClient = useQueryClient();
  const [prefs, updatePrefs] = useMobileLibraryPrefs();

  const activeGrade = controlledGrade ?? prefs.gradeFilter;
  const activeSort = controlledSort ?? prefs.sortBy;

  const refreshCachedLibraryQueries = (
    nextGrade: MobileExamLibraryGradeFilter,
    nextSort: MobileExamLibrarySortMode,
  ) => {
    const allEntries = queryClient.getQueriesData<CachedExamLibraryListResponse>({
      predicate: (q) => {
        const d = q.state.data as Partial<CachedExamLibraryListResponse> | undefined;
        return Boolean(d && Array.isArray(d.exams) && d.facets);
      },
    });
    for (const [key, data] of allEntries) {
      if (!data) continue;
      queryClient.setQueryData(
        key,
        applyMobileLibraryPrefsToResponse(data, { gradeFilter: nextGrade, sortBy: nextSort }),
      );
    }
  };

  const handleGrade = (next: MobileExamLibraryGradeFilter) => {
    if (onChangeGrade) {
      onChangeGrade(next);
      return;
    }
    updatePrefs({ gradeFilter: next });
    refreshCachedLibraryQueries(next, activeSort);
  };

  const handleSort = (next: MobileExamLibrarySortMode) => {
    if (onChangeSort) {
      onChangeSort(next);
      return;
    }
    updatePrefs({ sortBy: next });
    refreshCachedLibraryQueries(activeGrade, next);
  };

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.row}>
          {MOBILE_LIBRARY_GRADE_OPTIONS.map((opt) => (
            <Chip
              key={opt.key}
              label={opt.label}
              active={activeGrade === opt.key}
              onPress={() => handleGrade(opt.key)}
            />
          ))}
        </View>
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.row}>
          {MOBILE_LIBRARY_SORT_OPTIONS.map((opt) => (
            <Chip
              key={opt.key}
              label={`⇅ ${opt.label}`}
              active={activeSort === opt.key}
              onPress={() => handleSort(opt.key)}
            />
          ))}
        </View>
      </ScrollView>

      {typeof totalMatched === 'number' ? (
        <Text style={styles.countText}>Đang hiển thị {totalMatched} đề khớp bộ lọc</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  countText: { fontSize: 12, color: '#5a665e', fontWeight: '600' },
});
