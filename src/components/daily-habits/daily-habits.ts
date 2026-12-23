import { Component, Vue, Watch, toNative } from "vue-facing-decorator";
import { http, App, translate } from "lib";
import localDate from "@/modules/localDate";
import { lastDoneLabel } from "@/modules/lastDone";
import { celebrate } from "@/modules/confetti";
import { isApp } from "@/modules/platform";
import { healthState, connectHealth, syncSteps } from "@/modules/healthSteps";
import type { HealthState } from "@/modules/healthSteps";

// Daily must-dos (steps, abs, custom) shown on the home page, whatever the routine day is:
// the steps with their sync button, and the rest as chips that are ticked with a tap.
// Habits done inside the workout screen (always on), so they are not listed as daily to-dos.
// Abdominals is listed too, but as a read-only check: it is ticked by doing abdominals in any workout
const IN_WORKOUT = ['warmup', 'stretch'];

@Component
class DailyHabits extends Vue {

    // The steps written by hand: shown by tapping the figure
    editingSteps = false;

    habits: any[] = [];
    drafts: Record<number, { value: string }> = {};
    loading = false;
    savingId: number | null = null;

    readonly today = localDate();
    readonly yesterday = localDate(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - 1));

    // The card can also show yesterday, to tick what was forgotten
    day: 'today' | 'yesterday' = 'today';

    get date(): string {
        return this.day === 'yesterday' ? this.yesterday : this.today;
    }

    // Steps of the phone (installed app only): its state, and whether a sync is going on
    readonly isApp = isApp;
    health: HealthState = 'unavailable';
    syncing = false;

    created() {
        this.fetchHabits();
        this.initHealth();
    }

    // In the app, the steps are synced on their own when the permission is already given
    private initHealth() {
        if (!isApp) return;
        healthState().then(state => {
            this.health = state;
            if (state === 'ready') this.syncPhone(true);
        });
    }

    // The button of the steps: connects the first time (asks the permission), syncs after that
    phoneSteps() {
        if (this.syncing) return;
        if (this.health === 'ready') return this.syncPhone(false);

        this.syncing = true;
        connectHealth().then(ok => {
            this.health = ok ? 'ready' : this.health;
            if (ok) this.syncPhone(false);
        }).finally(() => { this.syncing = false; });
    }

    private syncPhone(silent: boolean) {
        this.syncing = true;
        syncSteps()
        .then(({ today }) => {
            this.fetchHabits();
            if (!silent) App.notification(translate.get('habits.card.syncedToday', { n: today })).setType('success').show();
        })
        .catch(() => { if (!silent) App.notification(translate.get('habits.card.syncError')).setType('error').show(); })
        .finally(() => { this.syncing = false; });
    }

    // Finishing every habit of today is celebrated (once a day)
    @Watch('doneCount')
    onDoneCount(now: number, before: number) {
        if (this.day !== 'today' || !this.habits.length || now !== this.habits.length || now <= before) return;
        const key = `wg_cel_habits_${localDate()}`;
        try {
            if (window.localStorage.getItem(key)) return;
            window.localStorage.setItem(key, '1');
        } catch { /* it just may repeat */ }
        celebrate();
    }

    setDay(day: 'today' | 'yesterday') {
        if (this.day === day) return;
        this.day = day;
        this.fetchHabits();
    }

    fetchHabits() {
        const date = this.date;
        this.loading = true;
        http.get('/habits').data({ date })
        .then((res: any) => { if (date === this.date) this.apply(res); })
        .catch(() => App.notification(translate.get('habits.card.errorLoad')).setType('error').show())
        .finally(() => { this.loading = false; });
    }

    apply(res: any) {
        const order = ['warmup', 'steps', 'abs', 'stretch'];
        const rank = (h: any) => (h.key ? order.indexOf(h.key) : order.length);
        // Only the habits scheduled for today (custom ones can be every N days or on given weekdays)
        this.habits = (res.habits ?? []).filter((h: any) => h.is_active && h.due !== false && !IN_WORKOUT.includes(h.key)).sort((a: any, b: any) => rank(a) - rank(b));

        const drafts: Record<number, any> = {};
        for (const h of this.habits) {
            drafts[h.id] = { value: h.log?.value != null ? String(h.log.value) : '' };
        }
        this.drafts = drafts;
    }

    lastDone(h: any): string {
        return lastDoneLabel(h.last_done);
    }

    get doneCount(): number {
        return this.habits.filter(h => this.isDone(h)).length;
    }

    // A weekly habit whose week is already reached counts as done, though it was not today
    isDone(h: any): boolean {
        return !!h.log?.completed || (!!h.week_target && h.week_done >= h.week_target);
    }

    get allDone(): boolean {
        return this.habits.length > 0 && this.doneCount === this.habits.length;
    }

    get statusLabel(): string {
        return this.habits.length ? `${this.doneCount}/${this.habits.length}` : '';
    }

    habitName(h: any): string {
        return h.name ?? translate.get(`habits.names.${h.key}`);
    }

    get steps(): any | null {
        return this.habits.find(h => h.kind === 'steps') ?? null;
    }

    get chips(): any[] {
        return this.habits.filter(h => h.kind !== 'steps');
    }

    // Ticked by something else (the abdominals of a workout, the food diary): the chip only informs
    isAuto(h: any): boolean {
        return h.in_workout || h.auto === 'protein';
    }

    tapChip(h: any) {
        if (!this.isAuto(h)) return this.toggle(h);
        const key = h.auto === 'protein' ? 'habits.card.proteinAuto' : 'habits.card.absHint';
        App.notification(translate.get(key, { n: h.log?.value ?? 0, goal: h.auto_target ?? '—' })).show();
    }

    chipNote(h: any): string {
        if (h.auto === 'protein') return `${h.log?.value ?? 0} / ${h.auto_target ?? '—'} g`;
        const goal = h.kind === 'sets' && !h.in_workout ? `${h.target_sets} × ${h.target_reps}` : '';
        if (h.week_target) return translate.get('habits.card.weekProgress', { done: h.week_done, target: h.week_target });
        if (h.log?.completed) return goal;
        return [goal, lastDoneLabel(h.last_done)].filter(Boolean).join(' · ');
    }

    format(n: number): string {
        return n.toLocaleString(({ ca: 'ca-ES', es: 'es-ES', en: 'en-GB' } as any)[translate.currentLanguage] ?? 'ca-ES');
    }

    progress(h: any): number {
        if (h.log?.completed) return 100;
        if (h.kind === 'steps' && h.target_value) return Math.min(100, Math.round(((h.log?.value ?? 0) / h.target_value) * 100));
        if (h.kind === 'sets' && h.target_sets) return Math.min(100, Math.round(((h.log?.sets_done ?? 0) / h.target_sets) * 100));
        return 0;
    }

    private save(h: any, body: any) {
        const date = this.date;
        this.savingId = h.id;
        http.put(`/habits/${h.id}/log`).data({ date, ...body })
        .then((res: any) => { if (date === this.date) this.apply(res); })
        .catch(() => App.notification(translate.get('habits.card.error')).setType('error').show())
        .finally(() => { this.savingId = null; });
    }

    toggle(h: any) {
        // Ticking the steps by hand means "I reached the goal": not valid if the steps written are below it
        const walked = h.log?.value ?? 0;
        if (h.kind === 'steps' && !h.log?.completed && walked > 0 && walked < h.target_value) {
            App.notification(translate.get('habits.card.stepsBelowGoal', { n: this.format(h.target_value - walked) })).setType('error').show();
            return;
        }
        this.save(h, { completed: !h.log?.completed });
    }

    saveSteps(h: any) {
        const value = this.drafts[h.id].value;
        if (value === '') return;
        this.save(h, { value: Number(value) });
    }
}
export default toNative(DailyHabits);
