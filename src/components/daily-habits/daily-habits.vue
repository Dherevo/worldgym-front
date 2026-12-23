<template>
    <div class="daily-habits">
        <div class="dh-head">
            <h2>{{ $t(day === 'today' ? 'habits.card.title' : 'habits.card.profileTitle') }}</h2>
            <span class="dh-count" :class="{ done: allDone }" v-if="statusLabel">{{ statusLabel }}</span>
            <button type="button" class="dh-day" :class="{ on: day === 'yesterday' }" @click="setDay(day === 'today' ? 'yesterday' : 'today')">{{ $t('habits.card.dayYesterday') }}</button>
            <a class="dh-link" @click.prevent="to('/habit-progress')" href="/habit-progress">{{ $t('habits.card.history') }} ›</a>
            <button type="button" class="dh-config" :aria-label="$t('habits.page.title')" :title="$t('habits.page.title')" @click="to('/habits')">
                <svg-icon name="heroicons-outline/cog-6-tooth" />
            </button>
        </div>

        <div v-if="loading && !habits.length" class="dh-loading">{{ $t('habits.card.loading') }}</div>

        <div v-if="steps" class="dh-steps" :class="{ done: steps.log?.completed }">
            <div class="dh-steps-row">
                <button type="button" class="dh-steps-value" @click="editingSteps = !editingSteps">
                    <strong>{{ format(steps.log?.value ?? 0) }}</strong>
                    <span>/ {{ format(steps.target_value) }} {{ $t('habits.card.steps') }}</span>
                </button>
                <button type="button" class="sync-btn" v-if="isApp && day === 'today'" :disabled="syncing" @click="phoneSteps()">
                    <svg-icon name="heroicons-outline/arrow-path" :class="{ spin: syncing }" />
                    {{ health === 'ready' ? $t('habits.card.sync') : $t('habits.card.connect') }}
                </button>
            </div>
            <div class="bar"><div class="fill" :style="{ width: progress(steps) + '%' }"></div></div>
            <div class="dh-steps-edit" v-if="editingSteps">
                <input type="number" inputmode="numeric" min="0" max="100000" step="100"
                    v-model="drafts[steps.id].value" @change="saveSteps(steps)" @keyup.enter="saveSteps(steps)" />
                <button type="button" class="dh-mark" :disabled="savingId === steps.id" @click="toggle(steps)">
                    {{ steps.log?.completed ? $t('habits.card.markUndone') : $t('habits.card.markDone') }}
                </button>
            </div>
            <small v-if="health === 'unavailable' && isApp && day === 'today'" class="muted">{{ $t('habits.card.healthMissing') }}</small>
        </div>

        <div class="dh-chips" v-if="chips.length">
            <button v-for="h in chips" :key="h.id" type="button" class="dh-chip" :class="{ done: isDone(h), auto: isAuto(h) }"
                :aria-pressed="isDone(h)" :disabled="savingId === h.id" @click="tapChip(h)">
                <span class="dh-mark-dot">{{ isDone(h) ? '✓' : '' }}</span>
                <span class="dh-chip-text">
                    <span class="dh-name">{{ habitName(h) }}</span>
                    <small>{{ chipNote(h) }}</small>
                </span>
            </button>
        </div>
    </div>
</template>

<script lang="ts" src="./daily-habits.ts"></script>
<style lang="scss" src="./daily-habits.scss"></style>
