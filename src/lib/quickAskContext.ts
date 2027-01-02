import { recordHandledCatchV605 } from "./runtimeSafetyV605";
import { router } from 'expo-router'; export type QuickAskMobileContext = { promptText: string; contextKind?: 'general' | 'bank' | 'library' | 'lesson';
  contextId?: number; contextLabel?: string; }; let pendingContext: QuickAskMobileContext | null = null;
const listeners = new Set<(ctx: QuickAskMobileContext) => void>(); export function openQuickAskWithContext(ctx: QuickAskMobileContext): void {
  pendingContext = ctx; for (const fn of listeners) { try { fn(ctx); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
  router.navigate('/(app)/(tabs)/ask'); }
export function consumePendingQuickAskContext(): QuickAskMobileContext | null { const value = pendingContext; pendingContext = null; return value; }
export function subscribeQuickAskContext(listener: (ctx: QuickAskMobileContext) => void,): () => void { listeners.add(listener); return () => {
    listeners.delete(listener); }; }
