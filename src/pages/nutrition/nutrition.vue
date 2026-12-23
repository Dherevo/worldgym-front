<template>
    <AppPage name="nutrition-page" layout="backoffice">
        <div class="nutrition-page">
            <div class="title-row">
                <h1><svg-icon name="awesome-solid/utensils" class="title-icon"/> {{ $t('nutrition.title') }}</h1>
                <button type="button" class="history-btn" :aria-label="$t('nutrition.historyBtn')" :title="$t('nutrition.historyBtn')" @click="to('/nutrition/history')">
                    <svg-icon name="heroicons-outline/calendar-days" />
                </button>
            </div>

            <div v-if="noPlantsAlert" class="weigh-banner plants-banner">
                <span>{{ $t('nutrition.noPlants') }}</span>
            </div>

            <div v-if="periodDay" class="weigh-banner plants-banner">
                <span>{{ $t('nutrition.periodIron') }}</span>
            </div>

            <div v-if="weighDue" class="weigh-banner">
                <span>{{ $t('nutrition.weighDue') }}</span>
                <button type="button" class="btn" @click="to('/profile')">{{ $t('nutrition.weighNow') }}</button>
            </div>

            <div class="week-strip">
                <button v-for="d in weekDays" :key="d.date" type="button" class="wk-day" :class="{ selected: d.selected, logged: d.logged }" :disabled="d.future" @click="selectDay(d.date)">
                    <span class="wk-letter">{{ d.letter }}</span>
                    <span class="wk-dot"><svg-icon v-if="d.logged" name="heroicons-outline/check" /></span>
                </button>
            </div>
            <button v-if="!isToday" type="button" class="today-link" @click="selectDay(localToday)">
                <svg-icon name="heroicons-outline/arrow-uturn-left" /> {{ $t('nutrition.toToday') }}
            </button>

            <div v-if="day" class="quick-add">
                <button type="button" class="btn quick-btn" @click="openAdd()">+ {{ $t('nutrition.addFood') }}</button>
            </div>

            <template v-if="loading && !day">
                <div class="card"><skeleton-block :rows="3" height="1.3rem" /></div>
                <div class="card"><skeleton-block :rows="4" height="1.1rem" /></div>
            </template>

            <template v-if="day">
                <div class="card kcal-card">
                    <div class="card-head">
                        <h2>{{ $t('nutrition.calories') }}</h2>
                        <button type="button" class="info-btn" :aria-label="$t('nutrition.info')" @click="infoModal = 'energy'">ⓘ</button>
                    </div>
                    <template v-if="day.ready">
                        <p class="big"><b><animated-number :value="day.eaten" /></b> <span class="muted">/ {{ day.min }} - {{ day.max }} kcal</span></p>
                        <div class="slim-track kcal-track"><div class="slim-fill" :class="kcalState" v-grow="kcalPct"></div><div class="slim-mark" :style="{ left: kcalMinPct + '%' }"></div></div>
                        <p class="kcal-left" :class="kcalState">{{ day.max - day.eaten >= 0 ? $t('nutrition.left', { n: day.max - day.eaten }) : $t('nutrition.over', { n: day.eaten - day.max }) }}</p>
                        <div class="protein-bar" v-if="proteinGoal">
                            <div class="protein-text">
                                <span>{{ $t('nutrition.protein', { n: Math.round(day.protein) }) }}</span>
                                <span class="muted">{{ $t('nutrition.proteinGoal', { min: proteinGoal.min, max: proteinGoal.max }) }}</span>
                            </div>
                            <div class="protein-track"><div class="protein-fill" :class="{ reached: day.protein >= proteinGoal.min }" v-grow="proteinPct"></div></div>
                        </div>
                        <p class="protein" v-else-if="day.protein > 0">{{ $t('nutrition.protein', { n: Math.round(day.protein) }) }}</p>
                    </template>
                    <p v-else class="muted">{{ $t('energy.needData') }}</p>
                </div>

                <details class="card macros-card fold" v-if="day.entries.length">
                    <summary>{{ $t('nutrition.macros.title') }}</summary>
                    <div v-if="macroBars" class="macro-bars">
                        <div v-for="b in macroBars" :key="b.key" class="macro-bar">
                            <div class="macro-text">
                                <span>{{ $t('nutrition.macros.' + b.key) }}: {{ b.noData ? '—' : b.value + ' ' + b.unit }}</span>
                                <span class="muted">{{ $t(b.ceiling ? 'nutrition.macros.max' : (b.range ? 'nutrition.macros.range' : 'nutrition.macros.goal'), { n: b.target, range: b.range, unit: b.unit }) }}</span>
                            </div>
                            <div class="protein-track"><div class="protein-fill macro-fill" :class="[b.key, { over: b.over }]" v-grow="b.pct"></div></div>
                        </div>
                    </div>
                    <p v-else class="extras">{{ $t('nutrition.extras', { carbs: dayExtras.carbs, fiber: dayExtras.fiber, saturates: dayExtras.saturates, sodium: dayExtras.sodium }) }}</p>
                    <small v-if="dayExtras.missing" class="muted">{{ $t('nutrition.extrasMissing', { n: dayExtras.missing }) }}</small>
                    <small class="muted">{{ $t('nutrition.macros.how') }}</small>
                </details>

                <div v-for="meal in meals" :key="meal" class="card meal">
                    <div class="meal-head">
                        <span class="meal-ico" :class="meal"><svg-icon :name="mealIcon(meal)" /></span>
                        <div class="meal-title">
                            <h2>{{ $t('nutrition.meals.' + meal) }}</h2>
                            <small v-if="entriesOf(meal).length" class="meal-macros">{{ subtotal(meal) }} kcal<template v-if="proteinOf(meal)"> / {{ proteinOf(meal) }} g P</template></small>
                        </div>
                        <div class="meal-side">
                            <button type="button" class="meal-menu" :class="{ active: menuMeal === meal }" :title="$t('nutrition.menu.title')" :aria-label="$t('nutrition.menu.title')" @click="onMealMenu(meal)"><svg-icon name="heroicons-outline/ellipsis-horizontal" /></button>
                            <template v-if="menuMeal === meal">
                                <div class="menu-backdrop" @click="menuMeal = null"></div>
                                <ul class="meal-popup" role="menu">
                                    <li><button type="button" role="menuitem" @click="openCopy(meal, 'from')"><svg-icon name="heroicons-outline/arrow-down-tray" /><span>{{ $t('nutrition.menu.copyFrom') }}</span></button></li>
                                    <li v-if="entriesOf(meal).length"><button type="button" role="menuitem" @click="openCopy(meal, 'to')"><svg-icon name="heroicons-outline/arrow-up-tray" /><span>{{ $t('nutrition.menu.copyTo') }}</span></button></li>
                                    <li v-if="entriesOf(meal).length"><button type="button" role="menuitem" @click="openShare(meal)"><svg-icon name="heroicons-outline/share" /><span>{{ $t('friends.share.action') }}</span></button></li>
                                    <li v-if="entriesOf(meal).length"><button type="button" role="menuitem" @click="menuSave(meal)"><svg-icon name="heroicons-outline/bookmark" /><span>{{ $t('foodAdd.saveMeal.action') }}</span></button></li>
                                </ul>
                            </template>
                        </div>
                    </div>

                    <TransitionGroup tag="ul" name="row" class="entry-list" v-if="entriesOf(meal).length">
                        <li v-for="e in entriesOf(meal)" :key="e.id">
                            <SwipeRow @edit="openEdit(e)" @delete="remove(e)">
                                <div class="e-row">
                            <div class="e-main">
                                <span class="e-name">{{ entryParts(e).name }}</span>
                                <small class="e-sub">{{ entryParts(e).qty !== '—' ? entryParts(e).qty : '' }}<template v-if="e.protein_g"><template v-if="entryParts(e).qty !== '—'"> · </template>{{ e.protein_g }} g {{ $t('nutrition.proteinShort') }}</template></small>
                            </div>
                            <span class="e-kcal">{{ e.kcal }}</span>
                                </div>
                            </SwipeRow>
                        </li>
                    </TransitionGroup>

                    <div v-if="saveMealFor === meal && entriesOf(meal).length" class="save-meal">
                        <form v-if="saveMealFor === meal" class="save-meal-form" @submit.prevent="saveAsMeal(meal)">
                            <input type="text" v-model="saveMealName" maxlength="150" :placeholder="$t('foodAdd.saveMeal.placeholder')" />
                            <button type="submit" class="btn" :disabled="!saveMealName.trim() || saveMealBusy">{{ $t('foodAdd.saveMeal.save') }}</button>
                            <button type="button" class="btn-link" @click="saveMealFor = null">{{ $t('nutrition.cancel') }}</button>
                        </form>
                    </div>

                    <form v-if="adding === meal" class="add-form" @submit.prevent="save()">
                        <div v-for="(r, i) in rows" :key="i" class="form-row">
                            <div v-if="r.food" class="food-line">
                                <strong>{{ r.food.name }}</strong>
                                <label class="amount"><input type="number" inputmode="decimal" min="0" step="1" v-model="r.amount" @input="onAmount(r)" :placeholder="$t('nutrition.amount')" /> <span>{{ r.food.unit === 'u' ? 'u.' : r.food.unit }}</span></label>
                            </div>
                            <input v-else type="text" v-model="r.name" maxlength="150" :placeholder="$t('nutrition.namePlaceholder')" />
                            <div class="row">
                                <label><span>kcal</span><input type="number" inputmode="numeric" min="0" max="5000" step="1" v-model="r.kcal" /></label>
                                <label><span>{{ $t('nutrition.proteinG') }}</span><input type="number" inputmode="decimal" min="0" max="500" step="0.1" v-model="r.protein" /></label>
                            </div>
                        </div>
                        <p v-if="saveHint" class="muted save-hint">{{ saveHint }}</p>
                        <div class="form-actions">
                            <button type="button" class="btn-link" @click="adding = null">{{ $t('nutrition.cancel') }}</button>
                            <button type="submit" class="btn" :disabled="saving || !canSave">{{ editingId ? $t('nutrition.update') : $t('nutrition.add') }}</button>
                        </div>
                    </form>
                    <template v-else>
                        <button type="button" class="btn-pill" @click="openAdd(meal)">+ {{ $t('nutrition.addTo', { meal: $t('nutrition.meals.' + meal).toLowerCase() }) }}</button>
                        <button v-if="!entriesOf(meal).length" type="button" class="btn-secondary" :disabled="copying" @click="copyPrevious(meal)"><svg-icon name="heroicons-outline/document-duplicate" /> {{ $t('nutrition.copyPrev') }}</button>
                    </template>
                </div>

                <details class="card weight-card fold" :open="!!fastPace">
                    <summary>{{ $t('nutrition.weightCard.title') }}</summary>
                    <template v-if="weightTrend">
                        <p class="w-big">{{ weightTrend.latest }} kg <small class="muted">· {{ historyLabel(weightTrend.date) }}</small></p>
                        <p v-if="weightTrend.perWeek !== null">{{ $t('nutrition.weightCard.real', { n: kgLabel(weightTrend.perWeek) }) }}</p>
                        <p v-else class="muted">{{ $t('nutrition.weightCard.needMore') }}</p>
                        <p v-if="expectedPerWeek !== null">{{ $t('nutrition.weightCard.expected', { n: kgLabel(expectedPerWeek), kcal: Math.round(avgDeficit) }) }}</p>
                        <p v-if="fastPace" class="w-verdict faster">{{ $t('nutrition.weightCard.fastPace', fastPace) }}</p>
                        <p v-if="weightVerdict" class="w-verdict" :class="weightVerdict">{{ $t('nutrition.weightCard.verdict.' + weightVerdict) }}</p>
                    </template>
                    <p v-else class="muted">{{ $t('nutrition.weightCard.empty') }}</p>
                    <button type="button" class="btn-add" @click="to('/measurements')">+ {{ $t('nutrition.weightCard.log') }}</button>
                </details>

                <WaterCard :date="date" />

            </template>

            <div v-if="copyDlg" class="modal-backdrop" @click.self="copyDlg = null">
                <div class="modal-box" role="dialog" aria-modal="true">
                    <h3>{{ $t(copyDlg.mode === 'from' ? 'nutrition.menu.copyFromTitle' : 'nutrition.menu.copyToTitle', { meal: $t('nutrition.meals.' + copyDlg.meal).toLowerCase() }) }}</h3>
                    <input type="date" class="copy-date" v-model="copyDlg.date" :max="localToday" />
                    <div class="dlg-actions">
                        <button type="button" class="btn-cancel" @click="copyDlg = null">{{ $t('nutrition.cancel') }}</button>
                        <button type="button" class="btn" :disabled="copying || !copyDlg.date || copyDlg.date > localToday || copyDlg.date === date" @click="confirmCopy()">{{ $t('nutrition.menu.copy') }}</button>
                    </div>
                </div>
            </div>

            <div v-if="shareDlg" class="modal-backdrop" @click.self="shareDlg = null">
                <div class="modal-box share-dlg" role="dialog" aria-modal="true">
                    <h3>{{ $t('friends.share.title', { meal: $t('nutrition.meals.' + shareDlg.meal).toLowerCase() }) }}</h3>
                    <p v-if="!shareDlg.loaded" class="muted">…</p>
                    <p v-else-if="!shareDlg.friends.length" class="muted">{{ $t('friends.share.noFriends') }}</p>
                    <template v-else>
                        <p class="muted">{{ $t('friends.share.hint') }}</p>
                        <label v-for="f in shareDlg.friends" :key="f.id" class="share-friend" :class="{ on: shareDlg.picked.includes(f.id) }">
                            <input type="checkbox" :value="f.id" v-model="shareDlg.picked" />
                            <span>{{ f.name }} <small>@{{ f.nickname }}</small></span>
                        </label>
                    </template>
                    <div class="dlg-actions">
                        <button type="button" class="btn-cancel" @click="shareDlg = null">{{ $t('nutrition.cancel') }}</button>
                        <button type="button" class="btn" :disabled="sharing || !shareDlg.picked.length" @click="confirmShare()">{{ $t('friends.share.send') }}</button>
                    </div>
                </div>
            </div>

            <div v-if="infoModal" class="modal-backdrop" @click.self="infoModal = null">
                <div class="modal-box" role="dialog" aria-modal="true">
                    <button type="button" class="modal-close" :aria-label="$t('nutrition.close')" @click="infoModal = null">✕</button>
                    <template v-if="infoModal === 'energy' && day">
                        <EnergyBar v-if="day.ready" :day="day" />
                        <p v-if="proteinGoal" class="muted">{{ $t('nutrition.proteinFor.' + day.goal, { min: proteinGoal.min, max: proteinGoal.max }) }}</p>
                        <p class="note">{{ $t('energy.water', { l: waterLiters }) }}</p>
                    </template>
                    <p class="note">{{ $t('energy.full') }}</p>
                </div>
            </div>

            <details class="card calc-card">
                <summary>{{ $t('nutrition.calc.title') }}</summary>
                <h3>{{ $t('nutrition.calc.burnedTitle') }}</h3>
                <p>{{ $t('nutrition.calc.burned') }}</p>
                <h3>{{ $t('nutrition.calc.eatenTitle') }}</h3>
                <p>{{ $t('nutrition.calc.eaten') }}</p>
                <h3>{{ $t('nutrition.calc.goalTitle') }}</h3>
                <p>{{ $t('nutrition.calc.goal') }}</p>
                <h3>{{ $t('nutrition.calc.marginTitle') }}</h3>
                <p>{{ $t('nutrition.calc.margin') }}</p>
                <h3>{{ $t('nutrition.calc.weightTitle') }}</h3>
                <p>{{ $t('nutrition.calc.weight') }}</p>
                <h3>{{ $t('nutrition.calc.tipsTitle') }}</h3>
                <ul>
                    <li v-for="n in 6" :key="n">{{ $t('nutrition.calc.tip' + n) }}</li>
                </ul>
            </details>
        </div>
    </AppPage>
</template>

<script lang="ts" src="./nutrition.ts"></script>
<style lang="scss" src="./nutrition.scss"></style>
