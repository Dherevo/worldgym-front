import { Component, Vue, toNative } from "vue-facing-decorator";
import { http, App, translate } from "lib";
import localDate from "@/modules/localDate";
import userStore from "@/modules/userStore";
import { proteinRange } from "@/modules/calories";
import { loadEnergyDay } from "@/modules/energyDay";

interface Row { date: string; label: string; eaten: number; burned: number | null; protein: number; balance: number | null; today: boolean }

// weight: kg change between the weighings that open and close the week, expected: kg the average deficit predicts, fast: lost more than 1 % of the weight
interface Week { key: string; label: string; rows: Row[]; protein: number | null; balance: number | null; weight: string | null; expected: string | null; fat: string | null; fast: boolean }

interface Cell { date: string; day: number; kcal: number; state: 'ok' | 'over' | 'low' | 'none'; today: boolean; future: boolean }

const pad = (n: number) => String(n).padStart(2, '0');
const localDateOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Month calendar of what was eaten: every day with its calories and whether it ended inside the goal saved for it.
// Tapping a day opens Menjar on that day
@Component({})
class FoodHistoryPage extends Vue {

    // First day of the month shown
    month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    items: any[] = [];
    loading = false;
    request = 0;
    weights: { date: string; weight_kg: number }[] = [];

    created() {
        this.load();
        http.get('/measurements').then((res: any) => { this.weights = res.items ?? []; }).catch(() => {});
    }

    // The first weighing from that day up to two days later (the Monday one, or the day after if it was missed)
    weighingFrom(date: string): { date: string; kg: number } | null {
        const [y, m, d] = date.split('-').map(Number);
        const end = localDateOf(new Date(y, m - 1, d + 2));
        const w = this.weights.find(x => String(x.date).slice(0, 10) >= date && String(x.date).slice(0, 10) <= end);
        return w ? { date: String(w.date).slice(0, 10), kg: Number(w.weight_kg) } : null;
    }

    kgLabel(n: number): string {
        const s = (Math.round(n * 10) / 10).toFixed(1);
        return (n > 0 ? '+' : '') + (translate.currentLanguage === 'en' ? s : s.replace('.', ','));
    }

    get monthLabel(): string {
        return this.month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    }

    // Monday first, with the narrow names of the weekdays of the language
    get weekdays(): string[] {
        return Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }).toUpperCase());
    }

    get canNext(): boolean {
        const now = new Date();
        return this.month.getFullYear() * 12 + this.month.getMonth() < now.getFullYear() * 12 + now.getMonth();
    }

    shiftMonth(n: number) {
        if (n > 0 && !this.canNext) return;
        this.month = new Date(this.month.getFullYear(), this.month.getMonth() + n, 1);
        this.load();
    }

    load() {
        const y = this.month.getFullYear(), m = this.month.getMonth();
        const from = `${y}-${pad(m + 1)}-01`;
        const to = `${y}-${pad(m + 1)}-${pad(new Date(y, m + 1, 0).getDate())}`;
        this.request += 1;
        const id = this.request;
        this.loading = true;
        // Today's burned calories are saved when the day is calculated: do it first, so today is in the list too
        const now = new Date();
        const current = y === now.getFullYear() && m === now.getMonth();
        (current ? loadEnergyDay().catch(() => {}) : Promise.resolve())
        .then(() => http.get('/nutrition/history').data({ from, to }))
        .then((res: any) => { if (id === this.request) this.items = res.items ?? []; })
        .catch(() => App.notification(translate.get('nutrition.errors.load')).setType('error').show())
        .finally(() => { if (id === this.request) this.loading = false; });
    }

    // Did the day end inside the eating goal saved for it? (days with nothing eaten are not judged)
    stateOf(h: any): 'ok' | 'over' | 'low' | 'none' {
        const e = h?.energy;
        if (!e || e.goal_min == null || !h.kcal) return 'none';
        if (h.kcal > e.goal_max) return 'over';
        return h.kcal >= e.goal_min ? 'ok' : 'low';
    }

    get cells(): (Cell | null)[] {
        const y = this.month.getFullYear(), m = this.month.getMonth();
        const days = new Date(y, m + 1, 0).getDate();
        const lead = (new Date(y, m, 1).getDay() + 6) % 7;
        const byDate = new Map<string, any>(this.items.map((h: any) => [String(h.date).slice(0, 10), h]));
        const today = localDate();

        const out: (Cell | null)[] = Array.from({ length: lead }, () => null);
        for (let d = 1; d <= days; d++) {
            const date = `${y}-${pad(m + 1)}-${pad(d)}`;
            const h = byDate.get(date);
            out.push({ date, day: d, kcal: h?.kcal ?? 0, state: this.stateOf(h), today: date === today, future: date > today });
        }
        return out;
    }

    // The days of the month with something logged or burned, newest first: eaten, burned, protein and the balance
    get rows(): Row[] {
        const today = localDate();
        return this.items
            .filter((h: any) => h.kcal > 0 || h.energy)
            .map((h: any): Row => {
                const date = String(h.date).slice(0, 10);
                const [y, mo, d] = date.split('-').map(Number);
                const burned = h.energy ? Number(h.energy.burned) : null;
                return {
                    date,
                    label: new Date(y, mo - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
                    eaten: h.kcal ?? 0,
                    burned,
                    protein: Math.round(h.protein_g ?? 0),
                    // A day with nothing logged is not a deficit: it is not counted
                    balance: burned !== null && h.kcal > 0 ? h.kcal - burned : null,
                    today: date === today,
                };
            })
            .sort((a: Row, b: Row) => b.date.localeCompare(a.date));
    }

    // The same days grouped by week (Monday to Sunday, only the days of the month shown), newest first. A week's protein is the
    // average of its logged days and its balance the average of the days with food and burned calories (days not logged are not counted)
    get weeks(): Week[] {
        const out: Week[] = [];
        const short = { day: 'numeric', month: 'short' } as const;
        for (const r of this.rows) {
            const [y, mo, d] = r.date.split('-').map(Number);
            const monday = new Date(y, mo - 1, d - (new Date(y, mo - 1, d).getDay() + 6) % 7);
            const key = `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
            let w = out.find(x => x.key === key);
            if (!w) {
                const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
                w = { key, label: `${monday.toLocaleDateString(undefined, short)} – ${sunday.toLocaleDateString(undefined, short)}`, rows: [], protein: null, balance: null, weight: null, expected: null, fat: null, fast: false };
                out.push(w);
            }
            w.rows.push(r);
        }

        for (const w of out) {
            const eaten = w.rows.filter(r => r.eaten > 0);
            if (eaten.length) w.protein = Math.round(eaten.reduce((s, r) => s + r.protein, 0) / eaten.length);
            const bal = w.rows.filter(r => r.balance !== null);
            if (bal.length) w.balance = Math.round(bal.reduce((s, r) => s + (r.balance as number), 0) / bal.length);
            // Fat the average balance equals over a week (7700 kcal per kg), shown beside the balance even before the next weighing
            if (w.balance !== null) w.fat = this.kgLabel((w.balance * 7) / 7700);

            // Real change between this week's weighing and the next one, against the one the deficit predicts. Needs both weighings
            // 6-8 days apart and at least 5 days with a balance, otherwise the comparison would be unfair
            if (bal.length < 5 || w.balance === null) continue;
            const next = new Date(Number(w.key.slice(0, 4)), Number(w.key.slice(5, 7)) - 1, Number(w.key.slice(8, 10)) + 7);
            const a = this.weighingFrom(w.key), b = this.weighingFrom(localDateOf(next));
            if (!a || !b) continue;
            const span = (new Date(b.date + 'T00:00:00').getTime() - new Date(a.date + 'T00:00:00').getTime()) / 86400000;
            if (span < 6 || span > 8) continue;
            const real = b.kg - a.kg;
            w.weight = this.kgLabel(real);
            w.expected = this.kgLabel((w.balance * 7) / 7700);
            w.fast = real < 0 && -real / a.kg > 0.01;
        }
        return out;
    }

    // Days with food logged, the averages over them, and the days that reached the minimum protein (null without the data for the goal)
    get summary(): { logged: number; avgKcal: number; avgProtein: number; proteinDays: number | null } {
        const logged = this.items.filter((h: any) => h.kcal > 0);
        if (!logged.length) return { logged: 0, avgKcal: 0, avgProtein: 0, proteinDays: null };

        const avg = (key: string) => Math.round(logged.reduce((s: number, h: any) => s + (Number(h[key]) || 0), 0) / logged.length);
        const goalOf = (h: any) => h.energy?.goal ?? userStore.data?.goal ?? 'maintain';
        let reached = 0;
        let known = false;
        for (const h of logged) {
            const g = proteinRange(userStore.data, goalOf(h));
            if (!g) continue;
            known = true;
            if ((h.protein_g ?? 0) >= g.min) reached++;
        }
        return { logged: logged.length, avgKcal: avg('kcal'), avgProtein: avg('protein_g'), proteinDays: known ? reached : null };
    }

    openDay(date: string) {
        this.$router.push({ path: '/nutrition', query: { date } });
    }
}
export default toNative(FoodHistoryPage);
