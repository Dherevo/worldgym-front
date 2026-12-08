<template>
    <AppPage name="cycle-page" layout="backoffice">
        <div class="cycle-page">

            <div class="page-header">
                <div>
                    <h1>{{ $t('cycle.title') }}</h1>
                    <p class="sub">{{ $t('cycle.sub') }}</p>
                </div>
                <div class="header-actions">
                    <button class="btn-secondary" @click="openIntimacy()">{{ $t('cycle.intimacy.add') }}</button>
                    <button class="btn-new" @click="openCreate()">{{ $t('cycle.logPeriod') }}</button>
                </div>
            </div>

            <div v-if="delay" class="delay-card">
                <div class="delay-title">{{ $t('cycle.delay.title') }}</div>
                <div class="delay-value">{{ delayTitle }}</div>
                <p class="delay-text">{{ delayContacts }} {{ delayLast }}</p>
                <p class="delay-hint">{{ $t('cycle.delay.hint') }}</p>
            </div>

            <div v-if="loading && !hasData" class="loading-text">{{ $t('cycle.loading') }}</div>

            <div v-else-if="!hasData" class="empty-card">
                <h3>{{ $t('cycle.emptyTitle') }}</h3>
                <p>{{ $t('cycle.emptyText') }}</p>
            </div>

            <div v-else class="summary">
                <div class="stat-card phase-card" v-if="phase">
                    <div class="stat-label">{{ $t('cycle.phase.label') }}</div>
                    <div class="stat-value">{{ $t('cycle.phase.' + phase.key) }}</div>
                    <div class="stat-hint">{{ $t('cycle.phase.day', { n: phase.day }) }}</div>
                    <div class="phase-text">{{ $t('cycle.phase.text.' + phaseKey) }}</div>
                </div>
                <div class="stat-card highlight">
                    <div class="stat-label">{{ $t('cycle.cards.today') }}</div>
                    <div class="stat-value">{{ todayStatus }}</div>
                </div>
                <div class="stat-card" v-if="nextPeriod">
                    <div class="stat-label">{{ $t('cycle.cards.nextPeriod') }}</div>
                    <div class="stat-value">{{ formatDate(nextPeriod.period_start, { day: 'numeric', month: 'long' }) }}</div>
                    <div class="stat-hint">{{ relative(nextPeriod.period_start) }}</div>
                </div>
                <div class="stat-card" v-if="nextOvulation">
                    <div class="stat-label">{{ $t('cycle.cards.nextOvulation') }}</div>
                    <div class="stat-value">{{ formatDate(nextOvulation.ovulation, { day: 'numeric', month: 'long' }) }}</div>
                    <div class="stat-hint">{{ relative(nextOvulation.ovulation) }}</div>
                </div>
                <div class="stat-card" v-if="nextFertile">
                    <div class="stat-label">{{ $t('cycle.cards.nextFertile') }}</div>
                    <div class="stat-value">{{ fertileRange }}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">{{ $t('cycle.cards.avgCycle') }}</div>
                    <div class="stat-value">{{ cycleLength }} {{ $t('cycle.cards.days') }}</div>
                    <div class="stat-hint">{{ $t('cycle.cards.avgPeriod') }}: {{ periodLength }} {{ $t('cycle.cards.days') }}</div>
                </div>
            </div>

            <div class="calendar">
                <div class="calendar-head">
                    <button class="nav-btn" :aria-label="$t('cycle.prevMonth')" @click="changeMonth(-1)">&lsaquo;</button>
                    <div class="month-label">{{ monthLabel }}</div>
                    <button class="nav-btn" :aria-label="$t('cycle.nextMonth')" @click="changeMonth(1)">&rsaquo;</button>
                </div>

                <div class="grid weekdays">
                    <div v-for="w in weekdays" :key="w">{{ w }}</div>
                </div>
                <div class="grid days">
                    <div v-for="c in cells" :key="c.date" class="day"
                        :class="[c.kind, { 'out': !c.inMonth, 'today': c.isToday }]">
                        <span>{{ c.day }}</span>
                        <i v-if="c.intimacy" class="intimacy-dot"></i>
                    </div>
                </div>

                <div class="legend">
                    <span class="legend-item"><i class="dot period"></i>{{ $t('cycle.legend.period') }}</span>
                    <span class="legend-item"><i class="dot predicted"></i>{{ $t('cycle.legend.predicted') }}</span>
                    <span class="legend-item"><i class="dot fertile"></i>{{ $t('cycle.legend.fertile') }}</span>
                    <span class="legend-item"><i class="dot ovulation"></i>{{ $t('cycle.legend.ovulation') }}</span>
                    <span class="legend-item"><i class="dot intimacy"></i>{{ $t('cycle.intimacy.legend') }}</span>
                </div>
            </div>

            <div class="history" v-if="hasData">
                <h3>{{ $t('cycle.history') }}</h3>
                <SwipeRow v-for="p in history" :key="p.id" class="history-swipe" @edit="openEdit(p)" @delete="remove(p)">
                    <div class="history-row">
                        <span class="history-dates">{{ periodRange(p) }}</span>
                    </div>
                </SwipeRow>
            </div>

            <div class="history intimacy-history">
                <h3>{{ $t('cycle.intimacy.title') }}</h3>
                <p v-if="!intimacyHistory.length" class="empty-line">{{ $t('cycle.intimacy.empty') }}</p>
                <SwipeRow v-for="i in intimacyHistory" :key="i.id" class="history-swipe" @edit="openIntimacy(i)" @delete="removeIntimacy(i)">
                    <div class="history-row">
                        <span class="history-dates">{{ formatDate(i.date) }}</span>
                        <span class="protection-tag" :class="{ ok: i.protected === true, risk: i.protected === false }">{{ protectionLabel(i.protected) }}</span>
                    </div>
                </SwipeRow>
            </div>

            <div class="settings">
                <h3>{{ $t('cycle.settings.title') }}</h3>
                <p class="settings-sub">{{ $t('cycle.settings.sub') }}</p>
                <div class="settings-fields">
                    <label class="field">
                        <span>{{ $t('cycle.settings.cycleLength') }}</span>
                        <input type="number" inputmode="numeric" min="21" max="45" v-model="cycleInput" :placeholder="String(cycleLength)" />
                    </label>
                    <label class="field">
                        <span>{{ $t('cycle.settings.periodLength') }}</span>
                        <input type="number" inputmode="numeric" min="2" max="10" v-model="periodInput" :placeholder="String(periodLength)" />
                    </label>
                    <button class="btn-save-settings" :disabled="savingSettings" @click="saveSettings()">
                        {{ savingSettings ? $t('cycle.modal.saving') : $t('cycle.modal.save') }}
                    </button>
                </div>
            </div>

            <p class="disclaimer">{{ $t('cycle.disclaimer') }}</p>

            <div v-if="showModal" class="modal-overlay" @click.self="showModal = false">
                <div class="modal">
                    <h3>{{ editingId ? $t('cycle.modal.editTitle') : $t('cycle.modal.newTitle') }}</h3>
                    <div class="form-group">
                        <label>{{ $t('cycle.modal.start') }}</label>
                        <input type="date" v-model="startDate" :max="todayStr" />
                    </div>
                    <div class="form-group">
                        <label>{{ $t('cycle.modal.end') }}</label>
                        <input type="date" v-model="endDate" :min="startDate" :max="todayStr" />
                    </div>
                    <div class="modal-actions">
                        <button class="btn-cancel" @click="showModal = false">{{ $t('cycle.modal.cancel') }}</button>
                        <button class="btn-save" :disabled="saving || !startDate" @click="save()">
                            {{ saving ? $t('cycle.modal.saving') : $t('cycle.modal.save') }}
                        </button>
                    </div>
                </div>
            </div>

            <div v-if="showIntimacy" class="modal-overlay" @click.self="showIntimacy = false">
                <div class="modal">
                    <h3>{{ intimacyEditing ? $t('cycle.intimacy.editTitle') : $t('cycle.intimacy.newTitle') }}</h3>
                    <div class="form-group">
                        <label>{{ $t('cycle.intimacy.day') }}</label>
                        <input type="date" v-model="intimacyDay" :max="todayStr" :disabled="intimacyEditing" />
                    </div>
                    <div class="form-group">
                        <label>{{ $t('cycle.intimacy.protection') }}</label>
                        <div class="segmented">
                            <button type="button" :class="{ active: intimacyProtected === null }" @click="intimacyProtected = null">{{ $t('cycle.intimacy.unknown') }}</button>
                            <button type="button" :class="{ active: intimacyProtected === true }" @click="intimacyProtected = true">{{ $t('cycle.intimacy.yes') }}</button>
                            <button type="button" :class="{ active: intimacyProtected === false }" @click="intimacyProtected = false">{{ $t('cycle.intimacy.no') }}</button>
                        </div>
                    </div>
                    <div class="modal-actions">
                        <button class="btn-cancel" @click="showIntimacy = false">{{ $t('cycle.modal.cancel') }}</button>
                        <button class="btn-save" :disabled="saving || !intimacyDay" @click="saveIntimacy()">
                            {{ saving ? $t('cycle.modal.saving') : $t('cycle.modal.save') }}
                        </button>
                    </div>
                </div>
            </div>

        </div>
    </AppPage>
</template>

<script lang="ts" src="./cycle.ts"></script>
<style lang="scss" src="./cycle.scss"></style>
