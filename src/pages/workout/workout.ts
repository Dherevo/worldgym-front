import { Component, Vue, Watch, toNative } from "vue-facing-decorator";
import { celebrate } from "@/modules/confetti";
import { http, App, translate } from "lib";
import { primaryMuscleNames } from "@/modules/muscles";
import localDate from "@/modules/localDate";
import { kcalFromSets, kcalLabel } from "@/modules/calories";
import { isApp } from "@/modules/platform";
import { startRestNotification, stopRestNotification, listenRestNotification, showActiveNotification, showLoggingNotification, showReadyNotification, LoggedSet } from "@/modules/restTimer";
import SectionTile from "@/components/section-tile/section-tile.vue";

type State = 'loading' | 'pick-exercise' | 'idle' | 'active' | 'logging' | 'resting' | 'choose' | 'abs-offer' | 'done';

import SearchInput from "@/components/search-input/search-input.vue";
import SwipeRow from "@/components/swipe-row/swipe-row.vue";
import ExerciseAnimation from "@/components/exercise-animation/exercise-animation.vue";
@Component({ components: { ExerciseAnimation, SectionTile, SearchInput, SwipeRow } })
class WorkoutPage extends Vue {

    workout: any = null;
    exercises: any[] = [];
    state: State = 'loading';
    isFreeWorkout: boolean = false;

    currentExerciseIdx = 0;
    doneCount = 0;

    wakeLock: any = null;

    // Timer exercici (compta amunt)
    exerciseSeconds = 0;
    exerciseInterval: any = null;
    // Absolute start of the running set (epoch ms): the stopwatch is computed from it, so it stays right in the background
    setStartedAt = 0;
    visHandler: (() => void) | null = null;
    // Notification buttons pressed while the workout is still loading: they run when it is ready
    queuedEvents: (() => void)[] = [];

    // Timer descans (compta avall)
    restSeconds = 0;
    restInterval: any = null;
    // Absolute end of the rest (epoch ms): the countdown is computed from it, so it stays right if the phone is locked
    restEndsAt = 0;
    removeRestListeners: (() => void) | null = null;

    // Formulari de log
    logReps = 10;
    logWeight = 0;
    logNotes = '';
    logFailed = false;
    logDropset = false;
    // After a dropset the user chooses the weight of the next set while resting
    nextWeight: number | null = null;
    savingSet = false;

    // Cercador d'exercicis (entrenament lliure)
    allExercises: any[] = [];
    exerciseQuery = '';
    exerciseResults: any[] = [];
    addingExercise: boolean = false;

    // Routine workouts: extra exercise panel and exercises skipped in earlier sessions
    showAdd = false;
    showPending = false;
    pendingItems: any[] = [];

    // Historial últimes sessions de l'exercici actual
    exerciseHistory: any[] = [];
    lastSetsByEx: Record<string, any[]> = {};
    // Ways the current exercise has been done before (Smith machine, free barbell...) and the form to add a new one
    variantOptions: string[] = [];
    addingVariant = false;
    variantOpen = false;
    newVariant = '';
    lastSetRef: { weId: number; id: number } | null = null;
    pendingRest: { weId: number; id: number; taken: number } | null = null;
    absOptions: any[] = [];
    absQuery = '';
    absOffered = false;
    noteText = '';
    coreGroupId: number | null = null;
    absPromise: Promise<any[]> | null = null;
    absWeId: number | null = null;
    restStartedAt = 0;
    exerciseRecord: { weight: number; reps: number } | null = null;

    // Sèries fetes en l'exercici actual (per mostrar taula live)
    loggedSets: any[] = [];

    // Resum final de l'entrenament
    completedExercises: any[] = [];

    // Edit or delete a set already logged in this workout (current or earlier exercise)
    editing: { weId: number; set: any; exIdx: number; isNew?: boolean; reps: number; weight: number; notes: string; failed: boolean; dropset: boolean; rest: number | null; duration: number | null } | null = null;
    // Exercises skipped in this workout (with their planned sets), shown in the list as discarded so they can be brought back
    skippedNow: any[] = [];
    savingEdit = false;

    // Daily must-dos done around the workout (warm-up, stretching) and the rating of the session
    habitsByKey: Record<string, any> = {};
    feedbackGiven: string | null = null;
    workoutStartedAt: string | null = null;
    activeSeconds: number | null = null;

    get workoutId() { return this.param('id'); }

    get currentExercise() { return this.exercises[this.currentExerciseIdx] ?? null; }

    get targetSet() {
        return this.currentExercise?.sets?.[this.doneCount] ?? null;
    }

    // Held for a time (plank): the "reps" of its sets are seconds, and it has no weight
    get isTimed(): boolean {
        return !!this.currentExercise?.exercise?.is_timed;
    }

    get isBodyweight() {
        return (this.currentExercise?.exercise?.is_bodyweight ?? false) || this.isTimed;
    }

    // Seconds to hold in the current set (0 when there is no target)
    get targetSeconds(): number {
        return this.isTimed ? Number(this.targetSet?.reps_target ?? this.targetSet?.reps) || 0 : 0;
    }

    get holdReached(): boolean {
        return this.targetSeconds > 0 && this.exerciseSeconds >= this.targetSeconds;
    }

    // "45 s" for a held exercise, the plain number for the others
    repsText(exercise: any, n: any): string {
        if (n === null || n === undefined || n === '') return '—';
        return exercise?.is_timed ? `${n} s` : String(n);
    }

    get totalSets() {
        const sets = this.currentExercise?.sets ?? [];
        return sets.length > 0 ? sets.length : -1;
    }

    get exerciseFormatted() {
        const m = Math.floor(this.exerciseSeconds / 60);
        const s = this.exerciseSeconds % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    get restFormatted() {
        const m = Math.floor(this.restSeconds / 60);
        const s = this.restSeconds % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    get workoutDuration(): string {
        if (!this.workoutStartedAt) return '';
        const secs = this.activeSeconds ?? Math.round((Date.now() - new Date(this.workoutStartedAt).getTime()) / 1000);
        const h = Math.floor(secs / 3600);
        const m = Math.floor((secs % 3600) / 60);
        if (h > 0) return translate.get('workout.duration.hoursMinutes', { h, m });
        return translate.get('workout.duration.minutes', { m });
    }

    get workoutKcal(): string {
        const secs = this.activeSeconds ?? Math.round((Date.now() - new Date(this.workoutStartedAt).getTime()) / 1000);
        const sets = [...this.completedExercises.flatMap((e: any) => e.sets ?? []), ...this.loggedSets];
        return this.workoutStartedAt ? kcalLabel(kcalFromSets(secs, sets)) : '';
    }

    get targetRestLabel() {
        const secs = this.targetSet?.rest_seconds ?? 0;
        if (!secs) return null;
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        let time: string;
        if (m === 0) time = translate.get('workout.restTime.seconds', { s });
        else if (s === 0) time = translate.get('workout.restTime.minutes', { m });
        else time = translate.get('workout.restTime.minutesSeconds', { m, s });
        return translate.get('workout.card.restLabel', { time });
    }

    created() {
        this.loadSkipped();
        this.fetchWorkout();
        this.fetchExerciseList();
        this.fetchHabits();
        this.fetchPending();

        // Buttons of the lock screen notification (only in the app)
        this.visHandler = () => { if (!document.hidden) this.syncTimers(); };
        document.addEventListener('visibilitychange', this.visHandler);

        listenRestNotification({
            onStartSet: () => this.whenReady(() => {
                // The service already removed its own notification: no need to stop it (it would race with the next one)
                if (this.state === 'resting') this.skipRest(false);
                if (this.state === 'idle') this.startSet();
            }),
            onStopSet: () => this.whenReady(() => { if (this.state === 'active') this.stopSet(); }),
            onLogSet: (set: LoggedSet) => this.whenReady(() => this.logFromNotification(set)),
            onExtraSet: () => this.whenReady(() => {
                // From the countdown: the rest is cut short (the service already removed its notification)
                if (this.state === 'resting') this.skipRest(false);
                if (this.state !== 'choose') return;
                this.continueSet();
                this.startSet();
            }),
            onNextExercise: () => this.whenReady(() => {
                if (this.state === 'resting') this.skipRest(false);
                if (this.state !== 'choose') return;
                this.nextExercise();
                // Waiting to start the first set of the next exercise (otherwise the screen of the app asks what to do)
                if (this.state === 'idle') this.notifyReady();
            }),
            onChanged: (endsAt: number) => {
                if (this.state !== 'resting') return;
                this.restEndsAt = endsAt;
                this.restSeconds = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
                this.persistTimer();
            },
        }).then(remove => { this.removeRestListeners = remove; });
    }

    unmounted() {
        if (this.exerciseInterval) clearInterval(this.exerciseInterval);
        if (this.restInterval) clearInterval(this.restInterval);
        if (this.visHandler) document.removeEventListener('visibilitychange', this.visHandler);
        // A set or a rest in progress goes on (its notification too): coming back to the workout picks it up again
        if (!['active', 'resting', 'logging'].includes(this.state)) stopRestNotification();
        if (this.removeRestListeners) this.removeRestListeners();
        this.releaseWakeLock();
        this.saveProgress();
    }

    fetchWorkout() {
        this.state = 'loading';
        http.get(`/workouts/${this.workoutId}`)
        .then((res: any) => {
            // An open circuit has its own screen (countdown, rounds and weights)
            if (res.circuit && res.status === 'active') { this.to(`/circuit/${res.circuit.routine_id}/${res.circuit.day_id}`); return; }
            this.workout = res;
            this.workoutStartedAt = res.started_at ?? new Date().toISOString();
            this.exercises = (res.workout_exercises ?? []).map((we: any) => ({
                ...we,
                sets: we.sets ?? []
            }));

            // Workout ja finalitzat
            if (res.status === 'finished') {
                this.activeSeconds = res.active_seconds ?? null;
                this.state = 'done';
                return;
            }

            // Entrenament lliure si no té routine_day_id
            // A recommended session comes with its exercises planned, so it follows the guided flow too
            this.isFreeWorkout = !res.routine_day_id && !res.recommended;

            if (this.exercises.length === 0) {
                this.state = 'pick-exercise';
                return;
            }

            // Reconstruir posició sempre des de les dades del backend
            // (una sèrie és "feta" si té reps !== null)
            this.reconstructProgress();
            this.state = 'idle';
            this.restoreTimer();
            this.loadExerciseHistory();
            this.loadAbsOptions();
            const queued = this.queuedEvents;
            this.queuedEvents = [];
            queued.forEach(fn => fn());
        })
        .catch(() => {});
    }

    fetchPending() {
        http.get('/pending-exercises').data({ date: localDate() })
        .then((res: any) => { this.pendingItems = res.items ?? []; })
        .catch(() => { this.pendingItems = []; });
    }

    // Skipped exercises of earlier days that are not already in this workout
    get addSuggestions(): any[] {
        const inWorkout = new Set(this.exercises.map((e: any) => e.exercise?.id));
        const skipped = new Set(this.skippedNow.map((p: any) => p.exercise_id));
        return this.pendingItems.filter((p: any) => !inWorkout.has(p.exercise_id) && !skipped.has(p.exercise_id));
    }

    pendingWhen(date: string): string {
        const [y, m, d] = date.split('-').map(Number);
        const locale = ({ ca: 'ca-ES', es: 'es-ES', en: 'en-GB' } as any)[translate.currentLanguage] ?? 'ca-ES';
        return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'long' });
    }

    // Extra exercises can be added at any moment between sets of a routine workout
    get canAdd(): boolean {
        return !this.isFreeWorkout && this.state === 'idle';
    }

    // Skipping or starting with another exercise only makes sense before the current one has sets logged
    get canReshuffle(): boolean {
        return this.canAdd && this.doneCount === 0;
    }

    persistOrder() {
        const order = this.exercises.map((we: any, i: number) => ({ id: we.id, order_index: i + 1 }));
        http.patch(`/workouts/${this.workoutId}/exercises/reorder`).data({ order })
        .catch(() => App.notification(translate.get('workout.errors.reorder')).setType('error').show());
    }

    // The planned order is the ideal one, but a machine can be busy: do this exercise now
    startWith(idx: number) {
        if (!this.canReshuffle || idx <= this.currentExerciseIdx || idx >= this.exercises.length) return;

        this.exercises.splice(this.currentExerciseIdx, 0, this.exercises.splice(idx, 1)[0]);
        this.persistOrder();
        this.exerciseHistory = [];
        this.exerciseRecord = null;
        this.loadExerciseHistory();
        this.saveProgress();
    }

    skipExercise() {
        if (!this.canReshuffle || !this.currentExercise) return;

        App.confirm(translate.get('workout.skip.confirm', { name: this.currentExercise.exercise?.name }))
        .then((ok: boolean) => {
            if (!ok) return;
            const we = this.currentExercise;
            http.delete(`/workouts/${this.workoutId}/exercises/${we.id}`)
            .then(() => {
                if (we.exercise) {
                    this.skippedNow.push({
                        exercise_id: we.exercise.id,
                        exercise: we.exercise,
                        variant: we.variant ?? null,
                        sets: (we.sets ?? []).filter((s: any) => s.reps === null).map((s: any) => ({ weight: s.weight, reps_target: s.reps_target ?? null, rest_seconds: s.rest_seconds ?? null })),
                    });
                    this.saveSkipped();
                }
                this.exercises.splice(this.currentExerciseIdx, 1);
                this.exerciseHistory = [];
                this.exerciseRecord = null;
                if (this.currentExerciseIdx >= this.exercises.length) {
                    this.finishOrOfferAbs();
                } else {
                    this.loadExerciseHistory();
                    this.saveProgress();
                }
            })
            .catch(() => App.notification(translate.get('workout.errors.skip')).setType('error').show());
        });
    }

    // Routine exercise with planned sets left: the user wants to move on after fewer sets
    get canFinishEarly(): boolean {
        return !this.isFreeWorkout && this.doneCount > 0 && this.totalSets > this.doneCount;
    }

    // Keeps the sets already logged, drops the planned ones that were never done, and goes to the next exercise
    finishExerciseEarly() {
        if (!this.canFinishEarly || !this.currentExercise) return;
        App.confirm(translate.get('workout.finishEarlyConfirm')).then((ok: boolean) => { if (ok) this.doFinishExerciseEarly(); });
    }

    doFinishExerciseEarly() {
        const we = this.currentExercise;
        if (!this.canFinishEarly || !we) return;

        if (this.restInterval) clearInterval(this.restInterval);
        this.restInterval = null;
        stopRestNotification();
        this.releaseWakeLock();

        const unused = (we.sets ?? []).slice(this.doneCount).filter((s: any) => s.id && s.reps === null);
        Promise.all(unused.map((s: any) => http.delete(`/workouts/${this.workoutId}/exercises/${we.id}/sets/${s.id}`)))
        .catch(() => App.notification(translate.get('workout.errors.saveSet')).setType('error').show())
        .finally(() => {
            we.sets = (we.sets ?? []).slice(0, this.doneCount);
            this.nextExercise();
        });
    }

    // From an empty free workout: drop it (nothing was logged) and let the app propose a session
    goRecommended() {
        http.delete(`/workouts/${this.workoutId}`)
        .catch(() => {})
        .finally(() => { this.to('/recommendation'); });
    }

    skippedKey() { return `wg_workout_skipped_${this.workoutId}`; }

    saveSkipped() {
        try { localStorage.setItem(this.skippedKey(), JSON.stringify(this.skippedNow)); } catch { /* ignorat */ }
    }

    loadSkipped() {
        try { this.skippedNow = JSON.parse(localStorage.getItem(this.skippedKey()) ?? '[]') ?? []; } catch { this.skippedNow = []; }
    }

    // Changed his mind and there is time: the exercise comes back right after the current one, with the sets it had planned
    restoreSkipped(sk: any) {
        if (this.addingExercise || !this.canAdd) return;
        this.addingExercise = true;
        http.post(`/workouts/${this.workoutId}/exercises`).data({ exercise_id: sk.exercise_id })
        .then((res: any) => {
            const we = { ...res, sets: res.sets ?? [] };
            return Promise.all((sk.sets ?? []).map((s: any, i: number) =>
                http.post(`/workouts/${this.workoutId}/exercises/${we.id}/sets`).data({ set_number: i + 1, weight: s.weight, reps_target: s.reps_target, rest_seconds: s.rest_seconds })
            )).then((sets: any[]) => {
                we.sets = sets;
                return sk.variant ? http.put(`/workouts/${this.workoutId}/exercises/${we.id}`).data({ variant: sk.variant }).then(() => { we.variant = sk.variant; return we; }) : we;
            });
        })
        .then((we: any) => {
            this.exercises.splice(this.currentExerciseIdx + 1, 0, we);
            this.persistOrder();
            this.skippedNow = this.skippedNow.filter((p: any) => p.exercise_id !== sk.exercise_id);
            this.saveSkipped();
            this.saveProgress();
        })
        .catch(() => App.notification(translate.get('workout.skip.restoreError')).setType('error').show())
        .finally(() => { this.addingExercise = false; });
    }

    openAdd() {
        this.exerciseQuery = '';
        this.exerciseResults = [];
        this.showAdd = true;
    }

    closeAdd() {
        this.showAdd = false;
    }

    // Added right after the current exercise (use the plan list to do it first)
    addExercise(ex: any) {
        if (this.addingExercise) return;
        this.addingExercise = true;
        http.post(`/workouts/${this.workoutId}/exercises`)
        .data({ exercise_id: ex.id })
        .then((res: any) => {
            this.exercises.splice(this.currentExerciseIdx + 1, 0, { ...res, sets: res.sets ?? [] });
            this.persistOrder();
            this.exerciseQuery = '';
            this.exerciseResults = [];
            this.showAdd = false;
            this.showPending = false;
            this.saveProgress();
        })
        .catch(() => App.notification(translate.get('workout.errors.addExercise')).setType('error').show())
        .finally(() => { this.addingExercise = false; });
    }

    // The API keeps nothing of a workout without sets or shorter than a minute: it answers empty, and the user is told.
    // (An answer given offline, still to be sent, is not one of these)
    notKept(res: any): boolean {
        if (res?.id || res?.offline) return false;
        App.notification(translate.get('workout.notKept')).show();
        return true;
    }

    finishRoutine() {
        this.flushRest();
        http.put(`/workouts/${this.workoutId}`)
        .data({ status: 'finished', finished_at: new Date().toISOString() })
        .then((res: any) => {
            if (this.notKept(res)) this.to('/');
            else this.activeSeconds = res?.active_seconds ?? null;
        })
        .catch(() => {});
        this.clearProgress();
        this.state = 'done';
        celebrate();
    }

    reconstructProgress() {
        this.completedExercises = [];
        this.loggedSets = [];
        this.currentExerciseIdx = 0;
        this.doneCount = 0;

        for (let i = 0; i < this.exercises.length; i++) {
            const sets = this.exercises[i].sets ?? [];
            const logged = sets.filter((s: any) => s.reps !== null);

            if (logged.length === sets.length && sets.length > 0 && i < this.exercises.length - 1) {
                // Totes les sèries fetes i no és l'últim exercici → completat
                this.completedExercises.push({
                    weId: this.exercises[i].id,
                    name: this.exercises[i].exercise?.name,
                    timed: !!this.exercises[i].exercise?.is_timed,
                    sets: logged,
                });
                this.currentExerciseIdx = i + 1;
                const doneId = this.exercises[i].exercise?.id;
                if (doneId) this.loadLastSets(doneId, this.exercises[i].variant ?? null);
            } else {
                // Exercici actual: algunes o cap sèrie feta
                this.currentExerciseIdx = i;
                this.loggedSets = logged;
                this.doneCount = logged.length;
                break;
            }
        }
    }

    // Sèrie número `idx` (0-based) de l'últim entrenament, o null si no en va fer tantes
    previousSet(idx: number, exerciseId?: number, variant?: string | null): any | null {
        if (exerciseId === undefined) return this.lastSetsFor(this.currentExercise?.exercise?.id, this.currentExercise?.variant)[idx] ?? null;
        return this.lastSetsFor(exerciseId, variant)[idx] ?? null;
    }

    // What the user did in this same set the last time, to know where to start: "12 reps × 70 kg"
    get lastTimeLabel(): string | null {
        const prev = this.previousSet(this.doneCount);
        if (!prev || Number(prev.reps) <= 0) return null;
        const weight = Number(prev.weight) || 0;
        if (this.isTimed) return translate.get('workout.card.lastTimeHold', { s: Number(prev.reps) });
        return weight > 0
            ? translate.get('workout.card.lastTime', { reps: Number(prev.reps), weight })
            : translate.get('workout.card.lastTimeBodyweight', { reps: Number(prev.reps) });
    }

    // Comment written on that same set the last time ("knee hurt", "lighter weight"...)
    get lastTimeNote(): string | null {
        const note = this.previousSet(this.doneCount)?.notes;
        return typeof note === 'string' && note.trim() ? note.trim() : null;
    }

    muscleLabel(exercise: any): string {
        return primaryMuscleNames(exercise);
    }

    // Note too long for its table cell: show it whole in a popup
    openNote(event: Event, text: string | null) {
        const el = event.currentTarget as HTMLElement;
        if (text && el.scrollWidth > el.clientWidth) this.noteText = text;
    }

    // Set to compare with: the same set number of the last workout
    prevFor(i: number, _sets: any[], exerciseId?: number, variant?: string | null): any | null {
        return this.previousSet(i, exerciseId, variant);
    }

    // Short difference text: "(+2)", "(-5 kg)", "(=)" or "" when there is nothing to compare with
    compareText(cur: any, prevValue: any, unit = ''): string {
        if (prevValue === null || prevValue === undefined) return '';
        const d = Math.round(((Number(cur) || 0) - (Number(prevValue) || 0)) * 100) / 100;
        if (d === 0) return '(=)';
        return `(${d > 0 ? '+' : ''}${d}${unit ? ' ' + unit.trim() : ''})`;
    }

    // Last sets are compared only with sessions done the same way (same variant, or none)
    lastKey(exerciseId: number, variant?: string | null): string {
        return `${exerciseId}|${variant ?? ''}`;
    }

    lastSetsFor(exerciseId?: number, variant?: string | null): any[] {
        return (exerciseId && this.lastSetsByEx[this.lastKey(exerciseId, variant)]) || [];
    }

    loadLastSets(exerciseId: number, variant?: string | null) {
        const key = this.lastKey(exerciseId, variant);
        if (this.lastSetsByEx[key]) return;
        http.get(`/stats/exercises/${exerciseId}/last-sets`).data({ exclude_workout_id: this.workoutId, with_variant: 1, variant: variant ?? '' })
        .then((res: any) => { this.lastSetsByEx[key] = res.sets ?? []; })
        .catch(() => {});
    }

    // The variant can only be chosen before the first set of the exercise is done
    get canPickVariant(): boolean {
        return this.state === 'idle' && this.doneCount === 0 && !!this.currentExercise;
    }

    loadVariants() {
        const exerciseId = this.currentExercise?.exercise?.id;
        this.variantOptions = [];
        this.addingVariant = false;
        this.variantOpen = false;
        this.newVariant = '';
        if (!exerciseId) return;
        http.get(`/stats/exercises/${exerciseId}/variants`)
        .then((res: any) => {
            if (this.currentExercise?.exercise?.id !== exerciseId) return;
            const list: string[] = res.variants ?? [];
            const current = this.currentExercise?.variant;
            this.variantOptions = current && !list.includes(current) ? [current, ...list] : list;
        })
        .catch(() => {});
    }

    setVariant(variant: string | null) {
        const we = this.currentExercise;
        if (!we || !this.canPickVariant || (we.variant ?? null) === variant) return;
        http.put(`/workouts/${this.workoutId}/exercises/${we.id}`).data({ variant: variant ?? '' })
        .then(() => {
            we.variant = variant;
            if (variant && !this.variantOptions.includes(variant)) this.variantOptions.push(variant);
            this.addingVariant = false;
            this.newVariant = '';
            this.exerciseHistory = [];
            this.exerciseRecord = null;
            this.loadExerciseHistory(false);
        })
        .catch(() => App.notification(translate.get('workout.variant.error')).setType('error').show());
    }

    addVariant() {
        const name = this.newVariant.trim().slice(0, 60);
        if (name) this.setVariant(name);
    }

    loadExerciseHistory(reloadVariants = true) {
        const exerciseId = this.currentExercise?.exercise?.id;
        if (!exerciseId) { this.exerciseHistory = []; this.exerciseRecord = null; this.variantOptions = []; return; }
        const variant = this.currentExercise?.variant ?? null;
        if (reloadVariants) this.loadVariants();
        this.loadLastSets(exerciseId, variant);
        http.get(`/stats/exercises/${exerciseId}`).data({ exclude_workout_id: this.workoutId, with_variant: 1, variant: variant ?? '' })
        .then((res: any) => {
            const sessions = res.sessions ?? [];
            this.exerciseHistory = sessions.slice(-2).reverse(); // les 2 més recents, primer la última
            // Calcular rècord de pes de totes les sessions
            let maxWeight = 0;
            let maxReps = 0;
            sessions.forEach((s: any) => {
                const w = parseFloat(s.max_weight) || 0;
                if (w > maxWeight) {
                    maxWeight = w;
                    maxReps = Math.round(parseFloat(s.max_reps ?? s.avg_reps) || 0);
                }
            });
            this.exerciseRecord = maxWeight > 0 ? { weight: maxWeight, reps: maxReps } : null;
        })
        .catch(() => { this.exerciseHistory = []; this.exerciseRecord = null; });
    }

    fetchExerciseList() {
        http.get('/exercises?pageSize=2000')
        .then((res: any) => { this.allExercises = res.items ?? []; })
        .catch(() => {});
    }

    filterExercises() {
        const q = this.exerciseQuery.toLowerCase();
        this.exerciseResults = q
            ? this.allExercises.filter(e => e.name.toLowerCase().includes(q)).slice(0, 8)
            : this.allExercises.slice(0, 8);
    }

    pickExercise(ex: any) {
        this.addingExercise = true;
        http.post(`/workouts/${this.workoutId}/exercises`)
        .data({ exercise_id: ex.id })
        .then((res: any) => {
            const we = { ...res, sets: [] };
            this.exercises.push(we);
            this.currentExerciseIdx = this.exercises.length - 1;
            this.doneCount = 0;
            this.exerciseQuery = '';
            this.exerciseResults = [];
            this.loadExerciseHistory();
            this.state = 'idle';
        })
        .catch(() => App.notification(translate.get('workout.errors.addExercise')).setType('error').show())
        .finally(() => { this.addingExercise = false; });
    }

    // --- EDITAR / ELIMINAR SÈRIES JA FETES ---

    openEdit(exIdx: number, set: any) {
        const we = this.exercises[exIdx];
        if (!we || !set?.id) return;
        this.editing = {
            weId: we.id, set, exIdx,
            reps: Number(set.reps) || 0, weight: Number(set.weight) || 0, notes: set.notes ?? '',
            failed: !!set.is_failed, dropset: !!set.is_dropset,
            rest: set.rest_seconds ?? null, duration: set.duration_seconds ?? null,
        };
    }

    // Sets already logged of an exercise (earlier ones come from the summary, the current one from the live list)
    setRows(exIdx: number): any[] {
        return exIdx === this.currentExerciseIdx ? this.loggedSets : (this.completedExercises[exIdx]?.sets ?? []);
    }

    // A set can be added to an earlier exercise, or to the current one once its planned sets are done
    canAddSet(exIdx: number): boolean {
        if (exIdx < this.currentExerciseIdx) return true;
        if (exIdx > this.currentExerciseIdx) return false;
        return (this.state === 'idle' || this.state === 'choose') && (this.totalSets === -1 || this.doneCount >= this.totalSets);
    }

    openAddSet(exIdx: number) {
        const we = this.exercises[exIdx];
        if (!we || !this.canAddSet(exIdx)) return;
        const list: any[] = exIdx === this.currentExerciseIdx ? this.loggedSets : (this.completedExercises[exIdx]?.sets ?? []);
        const last = list[list.length - 1];
        this.editing = {
            weId: we.id, set: null, exIdx, isNew: true,
            reps: Number(last?.reps) || 10, weight: Number(last?.weight) || 0, notes: '', failed: false, dropset: false,
            rest: null, duration: null,
        };
    }

    closeEdit() {
        this.editing = null;
    }

    get editingBodyweight(): boolean {
        const ex = this.exercises[this.editing?.exIdx ?? -1]?.exercise;
        return !!(ex?.is_bodyweight || ex?.is_timed);
    }

    saveEdit() {
        const e = this.editing;
        if (!e || this.savingEdit) return;
        const num = (v: any) => (v === null || v === undefined || v === '' ? null : Number(v));
        const data = { reps: e.reps, weight: this.editingBodyweight ? 0 : e.weight, notes: e.notes, is_failed: e.failed, is_dropset: e.dropset, rest_seconds: num(e.rest), duration_seconds: num(e.duration) };
        this.savingEdit = true;
        if (e.isNew) {
            this.saveNewSet(e, data);
            return;
        }
        http.put(`/workouts/${this.workoutId}/exercises/${e.weId}/sets/${e.set.id}`).data(data)
        .then(() => {
            Object.assign(e.set, data);
            const planned = (this.exercises[e.exIdx]?.sets ?? []).find((s: any) => s.id === e.set.id);
            if (planned && planned !== e.set) Object.assign(planned, data);
            this.editing = null;
        })
        .catch(() => App.notification(translate.get('workout.editSet.error')).setType('error').show())
        .finally(() => { this.savingEdit = false; });
    }

    saveNewSet(e: NonNullable<typeof this.editing>, data: any) {
        const we = this.exercises[e.exIdx];
        http.post(`/workouts/${this.workoutId}/exercises/${e.weId}/sets`).data(data)
        .then((res: any) => {
            const set = { ...res, ...data, set_number: res?.set_number ?? ((we.sets ?? []).length + 1) };
            we.sets = [...(we.sets ?? []), set];
            if (e.exIdx === this.currentExerciseIdx) {
                this.loggedSets.push(set);
                this.doneCount = this.loggedSets.length;
            } else if (this.completedExercises[e.exIdx]) {
                this.completedExercises[e.exIdx].sets.push(set);
            }
            this.editing = null;
            this.saveProgress();
        })
        .catch(() => App.notification(translate.get('workout.editSet.error')).setType('error').show())
        .finally(() => { this.savingEdit = false; });
    }

    deleteEdit() {
        const e = this.editing;
        if (!e || e.isNew || !e.set) return;
        this.deleteSet(e.exIdx, e.set);
    }

    // The trash icon of a row: asks, deletes and closes the editor if it was open on that set
    deleteSet(exIdx: number, set: any) {
        if (this.savingEdit || !set?.id) return;
        const weId = this.exercises[exIdx]?.id;
        App.confirm(translate.get('workout.editSet.deleteConfirm')).then((ok: boolean) => {
            if (!ok) return;
            this.savingEdit = true;
            http.delete(`/workouts/${this.workoutId}/exercises/${weId}/sets/${set.id}`)
            .then(() => this.removeLoggedSet(exIdx, set.id))
            .then(() => { if (this.editing?.set?.id === set.id) this.editing = null; })
            .catch(() => App.notification(translate.get('workout.editSet.error')).setType('error').show())
            .finally(() => { this.savingEdit = false; });
        });
    }

    removeLoggedSet(exIdx: number, setId: number) {
        const we = this.exercises[exIdx];
        const without = (list: any[]) => list.filter((s: any) => s.id !== setId);
        we.sets = without(we.sets ?? []);
        if (exIdx === this.currentExerciseIdx) {
            this.loggedSets = without(this.loggedSets);
            this.doneCount = this.loggedSets.length;
        } else if (this.completedExercises[exIdx]) {
            this.completedExercises[exIdx].sets = without(this.completedExercises[exIdx].sets);
        }
        // Rest time still pending for the deleted set is no longer needed
        if (this.lastSetRef?.id === setId) this.lastSetRef = null;
        if (this.pendingRest?.id === setId) this.pendingRest = null;
        this.saveProgress();
    }

    // --- ESCALFAMENT, ESTIRAMENTS I FEEDBACK ---

    fetchHabits() {
        http.get('/habits').data({ date: localDate() })
        .then((res: any) => {
            const map: Record<string, any> = {};
            for (const h of res.habits ?? []) if (h.key) map[h.key] = h;
            this.habitsByKey = map;
        })
        .catch(() => {});
    }

    markHabit(key: string) {
        const h = this.habitsByKey[key];
        if (!h) return;
        http.put(`/habits/${h.id}/log`).data({ date: localDate(), completed: true })
        .then(() => this.fetchHabits())
        .catch(() => {});
    }

    get showGeneralWarmup(): boolean {
        const h = this.habitsByKey.warmup;
        return this.state === 'idle' && this.currentExerciseIdx === 0 && this.doneCount === 0 && !!h && !h.log?.completed;
    }

    // Abdominals: optional extra at the end of every routine workout (always on; it logs the abs habit behind the scenes)
    get absHabit(): any | null {
        return this.habitsByKey.abs ?? null;
    }

    // Before closing a routine workout, offer an abdominals exercise (any exercise of the Core group) once
    // Exercises of the Core group, loaded in the background while training so the offer appears instantly
    loadAbsOptions(): Promise<any[]> {
        if (!this.absPromise) {
            this.absPromise = http.get('/muscle-groups')
            .then((res: any) => {
                const core = (res.items ?? []).find((g: any) => String(g.name).toLowerCase() === 'core');
                this.coreGroupId = core?.id ?? null;
                return core ? http.get('/exercises').data({ muscle_group_id: core.id, pageSize: 100 }) : { items: [] };
            })
            .then((res: any) => { this.absOptions = res.items ?? []; return this.absOptions; })
            .catch(() => [] as any[]);
        }
        return this.absPromise as Promise<any[]>;
    }

    // Without searching, only a few common ones that need no equipment (ids of the catalog; if they are not there, the first ones)
    get absShown(): any[] {
        const q = this.absQuery.trim().toLowerCase();
        if (q) return this.absOptions.filter((e: any) => String(e.name).toLowerCase().includes(q)).slice(0, 20);
        const common = [25, 117, 26, 151, 129, 58].map(id => this.absOptions.find((e: any) => e.id === id)).filter(Boolean);
        return common.length ? common : this.absOptions.slice(0, 6);
    }

    // The quick routine, already chosen: crunch, dead bug and side plank (empty if the catalog does not have them all)
    get absQuick(): any[] {
        const list = [25, 58, 129].map(id => this.absOptions.find((e: any) => e.id === id)).filter(Boolean);
        return list.length === 3 ? list : [];
    }

    // The three go to the end of the workout, one after the other
    async chooseAbsQuick() {
        if (this.addingExercise) return;
        this.addingExercise = true;
        const first = this.exercises.length;
        try {
            for (const ex of this.absQuick) {
                const res: any = await http.post(`/workouts/${this.workoutId}/exercises`).data({ exercise_id: ex.id });
                this.exercises.push({ ...res, sets: res.sets ?? [] });
            }
        } catch {
            App.notification(translate.get('workout.errors.addExercise')).setType('error').show();
        } finally {
            this.addingExercise = false;
        }
        // With some added it goes on with those
        if (this.exercises.length === first) return;
        this.absWeId = this.exercises[first].id;
        this.currentExerciseIdx = first;
        this.doneCount = 0;
        this.loggedSets = [];
        this.loadExerciseHistory();
        this.state = 'idle';
        this.saveProgress();
    }

    hasAbsExercise(): boolean {
        return this.exercises.some((we: any) => {
            const muscles = we.exercise?.muscles ?? [];
            const main = muscles.find((m: any) => m.pivot?.is_primary) ?? muscles[0];
            return !!main && ((this.coreGroupId !== null && main.muscle_group_id === this.coreGroupId) || main.name === 'Abdominals');
        });
    }

    finishOrOfferAbs() {
        const h = this.absHabit;
        if (this.isFreeWorkout || this.absOffered || !h || h.log?.completed || (h.week_target && h.week_done >= h.week_target)) { this.finishRoutine(); return; }

        this.absOffered = true;
        if (!this.absOptions.length) this.state = 'loading';
        this.loadAbsOptions().then((options: any[]) => {
            // Nothing to ask when this workout already has an abdominals exercise (planned or added)
            if (options.length && !this.hasAbsExercise()) this.state = 'abs-offer';
            else this.finishRoutine();
        });
    }

    chooseAbs(ex: any) {
        if (this.addingExercise) return;
        this.addingExercise = true;
        http.post(`/workouts/${this.workoutId}/exercises`).data({ exercise_id: ex.id })
        .then((res: any) => {
            this.exercises.push({ ...res, sets: res.sets ?? [] });
            this.absWeId = res.id;
            this.currentExerciseIdx = this.exercises.length - 1;
            this.doneCount = 0;
            this.loggedSets = [];
            this.loadExerciseHistory();
            this.state = 'idle';
            this.saveProgress();
        })
        .catch(() => App.notification(translate.get('workout.errors.addExercise')).setType('error').show())
        .finally(() => { this.addingExercise = false; });
    }

    // The abdominals habit counts as done once the abdominals exercise has sets logged
    markAbsDone() {
        const h = this.absHabit;
        const we = this.currentExercise;
        if (!h || !we || we.id !== this.absWeId || !this.loggedSets.length) return;
        const last = this.loggedSets[this.loggedSets.length - 1];
        http.put(`/habits/${h.id}/log`).data({ date: localDate(), completed: true, sets_done: this.loggedSets.length, reps: last.reps })
        .then(() => this.fetchHabits())
        .catch(() => {});
    }

    get stretchHabit(): any | null {
        return this.habitsByKey.stretch ?? null;
    }

    muscleGroupOf(we: any): number | null {
        const muscles = we?.exercise?.muscles ?? [];
        const primary = muscles.find((m: any) => m.pivot?.is_primary) ?? muscles[0];
        return primary?.muscle_group_id ?? null;
    }

    // Ramp-up sets (40/60/80% of the working weight) before the first exercise of each muscle group
    get warmupSets(): { weight: number; reps: number }[] {
        const we = this.currentExercise;
        if (!we || this.isBodyweight || this.doneCount !== 0 || this.state !== 'idle') return [];

        const group = this.muscleGroupOf(we);
        if (group === null) return [];
        if (this.exercises.slice(0, this.currentExerciseIdx).some((e: any) => this.muscleGroupOf(e) === group)) return [];

        const work = Number(this.targetSet?.weight) || Number(this.exerciseHistory[0]?.max_weight) || 0;
        if (work <= 0) return [];

        return ([[40, 10], [60, 6], [80, 3]] as number[][])
            .map(([pct, reps]) => ({ weight: Math.round(work * pct / 100 / 2.5) * 2.5, reps }))
            .filter(s => s.weight > 0);
    }

    sendFeedback(value: string) {
        http.put(`/workouts/${this.workoutId}/feedback`).data({ feedback: value })
        .then(() => { this.feedbackGiven = value; })
        .catch(() => {});
    }

    // --- FLUX ---

    startSet() {
        this.captureRest();
        this.exerciseSeconds = 0;
        this.setStartedAt = Date.now();
        this.state = 'active';
        this.runSetInterval();
        this.acquireWakeLock();
        this.notifyActive();
    }

    runSetInterval() {
        if (this.exerciseInterval) clearInterval(this.exerciseInterval);
        this.exerciseInterval = setInterval(() => this.syncTimers(), 1000);
    }

    // The timers are computed from absolute times, so after the phone was locked, or the page left, they are right again
    syncTimers() {
        if (this.state === 'active' && this.setStartedAt) {
            this.exerciseSeconds = Math.max(0, Math.floor((Date.now() - this.setStartedAt) / 1000));
        } else if (this.state === 'resting') {
            this.tickRest();
        }
    }

    // Notification buttons can arrive while the workout loads (coming back to the page): they wait
    whenReady(fn: () => void) {
        if (this.state === 'loading') this.queuedEvents.push(fn);
        else fn();
    }

    stopSet() {
        clearInterval(this.exerciseInterval);
        this.exerciseInterval = null;
        if (this.setStartedAt) this.exerciseSeconds = Math.max(0, Math.floor((Date.now() - this.setStartedAt) / 1000));
        this.enterLogging();
    }

    enterLogging() {

        const lastLogged = this.loggedSets.length > 0 ? this.loggedSets[this.loggedSets.length - 1] : null;
        const lastSessionWeight = this.exerciseHistory.length > 0 ? (parseFloat(this.exerciseHistory[0]?.max_weight) || 0) : 0;
        // First set: same set of the last workout; the next ones start from the set just done today
        const prev = lastLogged ?? this.previousSet(0);

        // The API sends decimals as strings ("20.00"): they must be numbers or "+" concatenates
        this.logReps = Number(prev?.reps ?? this.targetSet?.reps_target ?? this.targetSet?.reps ?? 12) || 12;
        // A held exercise: what was held in this set (the timer) is what is logged
        if (this.isTimed) this.logReps = Math.max(1, this.exerciseSeconds);
        this.logWeight = this.isBodyweight ? 0 : (Number(prev?.weight ?? this.targetSet?.weight ?? lastSessionWeight) || 0);
        if (this.nextWeight !== null && !this.isBodyweight) this.logWeight = Number(this.nextWeight) || 0;
        this.nextWeight = null;
        this.logNotes = '';
        this.logFailed = false;
        this.logDropset = false;
        this.state = 'logging';
        this.releaseWakeLock();
        this.notifyLogging();
    }

    submitSet() {
        this.flushRest();
        const we = this.currentExercise;
        const target = this.targetSet;
        const restSecs = target?.rest_seconds ?? 90;
        this.savingSet = true;

        const req = target?.id
            ? http.put(`/workouts/${this.workoutId}/exercises/${we.id}/sets/${target.id}`)
              .data({ reps: this.logReps, weight: this.logWeight, rest_seconds: restSecs, duration_seconds: this.exerciseSeconds, notes: this.logNotes, is_failed: this.logFailed, is_dropset: this.logDropset })
            : http.post(`/workouts/${this.workoutId}/exercises/${we.id}/sets`)
              .data({ set_number: this.doneCount + 1, reps: this.logReps, weight: this.logWeight, rest_seconds: restSecs, duration_seconds: this.exerciseSeconds, notes: this.logNotes, is_failed: this.logFailed, is_dropset: this.logDropset });

        req.then((res: any) => {
            this.lastSetRef = { weId: we.id, id: target?.id ?? res?.id };
            this.loggedSets.push({
                id: target?.id ?? res?.id,
                set_number: this.doneCount + 1,
                reps: this.logReps,
                weight: this.logWeight,
                notes: this.logNotes,
                is_failed: this.logFailed,
                is_dropset: this.logDropset,
            });
            this.nextWeight = this.logDropset && !this.isBodyweight ? this.logWeight : null;
            this.doneCount++;
            this.saveProgress();
            this.startRest(restSecs);
        })
        .catch(() => {
            App.notification(translate.get('workout.errors.saveSet')).setType('error').show();
            // The notification was left as "saving": offer the buttons again
            this.notifyLogging();
        })
        .finally(() => { this.savingSet = false; });
    }

    // Real rest = time from logging a set to starting the next one. Computed locally when the next set
    // starts and sent later with the next save, so skipping the rest never waits for the backend
    captureRest() {
        const ref = this.lastSetRef;
        if (!ref?.id || !this.restStartedAt) return;
        this.pendingRest = { weId: ref.weId, id: ref.id, taken: Math.max(0, Math.round((Date.now() - this.restStartedAt) / 1000)) };
        this.lastSetRef = null;
        this.restStartedAt = 0;
    }

    flushRest() {
        const p = this.pendingRest;
        if (!p) return;
        this.pendingRest = null;
        http.put(`/workouts/${this.workoutId}/exercises/${p.weId}/sets/${p.id}`).data({ rest_seconds: p.taken }).catch(() => {});
    }

    startRest(seconds: number) {
        this.restStartedAt = Date.now();
        this.restSeconds = seconds;
        this.restEndsAt = Date.now() + seconds * 1000;
        this.state = 'resting';
        this.acquireWakeLock();
        this.notifyRest();
        this.runRestInterval();
    }

    runRestInterval() {
        if (this.restInterval) clearInterval(this.restInterval);
        this.restInterval = setInterval(() => this.tickRest(), 1000);
    }

    tickRest() {
        if (this.state !== 'resting') return;
        this.restSeconds = Math.max(0, Math.ceil((this.restEndsAt - Date.now()) / 1000));
        if (this.restSeconds <= 0) {
            if (this.restInterval) clearInterval(this.restInterval);
            this.restInterval = null;
            this.releaseWakeLock();
            // In the app the notification already makes the sound and vibrates
            if (!isApp) this.vibrate();
            this.afterRest();
        }
    }

    // --- Timer in progress, kept so leaving the page (or the app being closed) does not lose it ---

    @Watch('state')
    onStateChange() {
        this.persistTimer();
    }

    timerKey() { return `wg_workout_timer_${this.workoutId}`; }

    persistTimer() {
        if (!this.workoutId || this.state === 'loading') return;
        const base = { idx: this.currentExerciseIdx, done: this.doneCount };
        let timer: any = null;
        if (this.state === 'active') timer = { ...base, kind: 'active', startedAt: this.setStartedAt };
        else if (this.state === 'logging') timer = { ...base, kind: 'logging', seconds: this.exerciseSeconds, startedAt: this.setStartedAt };
        else if (this.state === 'resting') timer = { ...base, kind: 'rest', endsAt: this.restEndsAt, restStartedAt: this.restStartedAt };
        try {
            if (timer) localStorage.setItem(this.timerKey(), JSON.stringify(timer));
            else localStorage.removeItem(this.timerKey());
        } catch { /* ignorat */ }
    }

    // Picks up a set or a rest that was running when the page was left. It only counts if it is the same position
    restoreTimer() {
        let t: any = null;
        try { t = JSON.parse(localStorage.getItem(this.timerKey()) ?? 'null'); } catch { /* ignorat */ }
        if (!t || t.idx !== this.currentExerciseIdx || t.done !== this.doneCount) return;

        if (t.kind === 'active' && t.startedAt) {
            this.setStartedAt = t.startedAt;
            this.exerciseSeconds = Math.max(0, Math.floor((Date.now() - t.startedAt) / 1000));
            this.state = 'active';
            this.runSetInterval();
            this.acquireWakeLock();
            this.notifyActive();
        } else if (t.kind === 'logging') {
            this.setStartedAt = t.startedAt ?? 0;
            this.exerciseSeconds = t.seconds ?? 0;
            this.enterLogging();
        } else if (t.kind === 'rest' && t.endsAt) {
            this.restEndsAt = t.endsAt;
            this.restStartedAt = t.restStartedAt ?? 0;
            this.restSeconds = Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000));
            if (this.restSeconds > 0) {
                this.state = 'resting';
                this.runRestInterval();
                this.acquireWakeLock();
                this.notifyRest();
            } else {
                // It ended while away (the notification already told the user)
                this.afterRest();
            }
        }
    }

    // Lock screen notification with the countdown (only in the app)
    notifyRest() {
        const name = this.currentExercise?.exercise?.name ?? '';
        startRestNotification({
            endsAt: this.restEndsAt,
            title: translate.get('workout.rest.title'),
            text: name,
            addLabel: translate.get('workout.rest.notificationAdd'),
            subLabel: translate.get('workout.rest.notificationSub'),
            startLabel: translate.get('workout.rest.notificationStart'),
            doneTitle: translate.get('workout.rest.notificationDone'),
            doneText: name,
            choose: this.totalSets === -1 || this.doneCount >= this.totalSets,
            extraLabel: translate.get('workout.rest.notificationExtra'),
            nextLabel: translate.get('workout.rest.notificationNext'),
        });
    }

    // Lock screen notification while the set is running (stopwatch + "finish set")
    notifyActive() {
        showActiveNotification({
            startedAt: Date.now() - this.exerciseSeconds * 1000,
            title: this.currentExercise?.exercise?.name ?? '',
            text: translate.get('workout.rest.notificationSetN', { n: this.doneCount + 1 }),
            finishLabel: translate.get('workout.rest.notificationFinish'),
        });
    }

    // Lock screen notification to log the set: the suggested reps and weight in one tap, or typed
    notifyLogging() {
        const bodyweight = this.isBodyweight;
        showLoggingNotification({
            title: translate.get('workout.rest.notificationLogTitle'),
            text: this.currentExercise?.exercise?.name ?? '',
            sameLabel: this.isTimed ? `✓ ${this.logReps} s` : bodyweight ? `✓ ${this.logReps} reps` : `✓ ${this.logReps} × ${this.logWeight} kg`,
            editLabel: translate.get('workout.rest.notificationEdit'),
            inputHint: translate.get(this.isTimed ? 'workout.rest.notificationHintHold' : bodyweight ? 'workout.rest.notificationHintBodyweight' : 'workout.rest.notificationHint'),
            savingText: translate.get('workout.rest.notificationSaving'),
            reps: this.logReps,
            weight: this.logWeight,
        });
    }

    notifyReady() {
        showReadyNotification({
            title: this.currentExercise?.exercise?.name ?? '',
            text: translate.get('workout.rest.notificationReady'),
            startLabel: translate.get('workout.rest.notificationStart'),
        });
    }

    // The set was logged from the notification: with the suggested values, or with "reps kg" typed in the text field
    logFromNotification(set: LoggedSet) {
        if (this.state !== 'logging' || this.savingSet) return;

        if (set.input !== undefined) {
            // "12 70", "12x70", "12 70,5": first number reps, second one weight (bodyweight exercises only need reps)
            const nums = (set.input.match(/\d+(?:[.,]\d+)?/g) ?? []).map(n => parseFloat(n.replace(',', '.')));
            const reps = Math.round(nums[0]);
            const weight = this.isBodyweight ? 0 : nums[1];
            // Not numbers (or no weight typed for a weighted exercise) are rejected too, hence isFinite
            if (!Number.isFinite(reps) || reps <= 0 || !Number.isFinite(weight) || weight < 0) {
                this.notifyLogging();
                return;
            }
            this.logReps = reps;
            this.logWeight = weight;
        } else {
            this.logReps = Number(set.reps) || this.logReps;
            this.logWeight = this.isBodyweight ? 0 : Number(set.weight) || 0;
        }
        this.submitSet();
    }

    adjustRest(delta: number) {
        this.restEndsAt += delta * 1000;
        this.restSeconds = Math.max(0, Math.ceil((this.restEndsAt - Date.now()) / 1000));
        this.persistTimer();
        this.notifyRest();
    }

    skipRest(stopNotification = true) {
        if (this.restInterval) clearInterval(this.restInterval);
        this.restInterval = null;
        if (stopNotification) stopRestNotification();
        this.releaseWakeLock();
        this.afterRest();
    }

    afterRest() {
        // Without planned sets (free workout, or a routine exercise with no sets target) there is
        // no count to finish at, so ask instead of offering another set forever
        // Planned sets done: let the user add an extra set or move on (never jump on its own)
        if (this.totalSets === -1 || this.doneCount >= this.totalSets) {
            this.state = 'choose';
        } else {
            this.state = 'idle';
        }
    }

    continueSet() {
        this.state = 'idle';
    }

    nextExercise() {
        // Guardar l'exercici actual al resum final (sempre, per mantenir índexos alineats)
        this.markAbsDone();
        if (this.currentExercise) {
            this.completedExercises.push({
                weId: this.currentExercise.id,
                name: this.currentExercise.exercise?.name,
                timed: this.isTimed,
                sets: [...this.loggedSets],
            });
        }
        this.doneCount = 0;
        this.nextWeight = null;
        this.exerciseHistory = [];
        this.exerciseRecord = null;
        this.loggedSets = [];
        if (this.isFreeWorkout) {
            // Entrenament lliure: sempre demanar quin és el següent exercici
            this.exerciseQuery = '';
            this.exerciseResults = [];
            this.state = 'pick-exercise';
            this.saveProgress();
        } else {
            this.currentExerciseIdx++;
            if (this.currentExerciseIdx >= this.exercises.length) {
                this.finishOrOfferAbs();
            } else {
                this.loadExerciseHistory();
                this.state = 'idle';
                this.saveProgress();
            }
        }
    }

    formatHistoryDate(date: string) {
        return new Date(date).toLocaleDateString(({ ca: 'ca-ES', es: 'es-ES', en: 'en-GB' } as any)[translate.currentLanguage] ?? 'ca-ES', { day: 'numeric', month: 'short' });
    }

    finishWorkout() {
        App.confirm(translate.get('workout.finishConfirm'))
        .then((ok: boolean) => {
            if (ok) {
                this.flushRest();
                http.put(`/workouts/${this.workoutId}`)
                .data({ status: 'finished', finished_at: new Date().toISOString() })
                .then((res: any) => {
                    this.clearProgress();
                    this.to(this.notKept(res) ? '/' : '/workouts');
                })
                .catch(() => {
                    this.clearProgress();
                    this.to('/workouts');
                });
            }
        });
    }

    async acquireWakeLock() {
        try {
            if ('wakeLock' in navigator) {
                this.wakeLock = await (navigator as any).wakeLock.request('screen');
            }
        } catch { /* ignorat */ }
    }

    releaseWakeLock() {
        if (this.wakeLock) { this.wakeLock.release(); this.wakeLock = null; }
    }

    vibrate() {
        try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch { /* ignorat */ }
    }

    saveProgress() {
        if (!this.workoutId || this.state === 'loading') return;
        try {
            localStorage.setItem(`wg_workout_${this.workoutId}`, JSON.stringify({
                currentExerciseIdx: this.currentExerciseIdx,
                doneCount: this.doneCount,
                isFreeWorkout: this.isFreeWorkout,
            }));
        } catch { /* ignorat */ }
    }

    restoreProgress(): boolean {
        try {
            const saved = localStorage.getItem(`wg_workout_${this.workoutId}`);
            if (!saved) return false;
            const data = JSON.parse(saved);
            this.currentExerciseIdx = data.currentExerciseIdx ?? 0;
            this.doneCount = data.doneCount ?? 0;
            this.isFreeWorkout = data.isFreeWorkout ?? false;
            return true;
        } catch { return false; }
    }

    clearProgress() {
        try {
            localStorage.removeItem(`wg_workout_${this.workoutId}`);
            localStorage.removeItem(this.timerKey());
        } catch { /* ignorat */ }
    }
}
export default toNative(WorkoutPage);
