<template>
    <AppPage name="food-add-page" layout="backoffice">
        <div class="food-add-page">
            <header class="fa-head">
                <BackButton class="fa-back" :label="''" @click="back()" />
                <div class="fa-meal">
                    <select v-if="mealChosen" v-model="meal" :aria-label="$t('foodAdd.meal')">
                        <option v-for="m in meals" :key="m" :value="m">{{ $t('nutrition.meals.' + m) }}</option>
                    </select>
                    <small v-if="dateLabel" class="muted">{{ dateLabel }}</small>
                </div>
            </header>

            <div v-if="!mealChosen" class="fa-pick">
                <h2>{{ $t('foodAdd.whichMeal') }}</h2>
                <button v-for="m in meals" :key="m" type="button" class="fa-pick-btn" @click="pickMeal(m)">
                    <svg-icon :name="mealIcons[m] ?? mealIcons.other" /><span>{{ $t('nutrition.meals.' + m) }}</span>
                </button>
            </div>

            <template v-if="mealChosen">
            <SearchInput class="fa-search" v-model="query" @input="onQuery()" :placeholder="$t('foodAdd.search')" />

            <div class="fa-segrow">
                <div class="fa-seg" role="tablist">
                    <button type="button" role="tab" :class="{ on: tab === 'all' }" @click="selectTab('all')">{{ $t('foodAdd.tabs.all') }}</button>
                    <button type="button" role="tab" :class="{ on: tab === 'mine' }" @click="selectTab('mine')">{{ $t('foodAdd.tabs.mine') }}</button>
                </div>
                <button v-if="tab === 'all'" type="button" class="fa-filter-btn" :class="{ on: showFilters || filtersActive }" :aria-label="$t('foodAdd.filters.title')" @click="showFilters = !showFilters">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg>
                    <i v-if="filtersActive" class="fa-dot"></i>
                </button>
            </div>

            <form v-if="showFilters && tab === 'all'" class="fa-filters" @submit.prevent="applyFilters()">
                <p class="muted">{{ $t('foodAdd.filters.hint') }}</p>
                <label class="fa-f-wide"><span>{{ $t('foodAdd.filters.category') }}</span>
                    <select v-model="filters.category">
                        <option value="">{{ $t('foodAdd.filters.anyCategory') }}</option>
                        <option v-for="c in filterCats" :key="c.id" :value="String(c.id)">{{ c.label }}</option>
                    </select>
                </label>
                <label class="fa-f-wide"><span>{{ $t('foodAdd.filters.brand') }}</span><input v-model="filters.brand" type="text" maxlength="60" placeholder="Hacendado" /></label>
                <label><span>{{ $t('foodAdd.filters.proteinMin') }}</span><input v-model="filters.protein_min" type="number" min="0" inputmode="decimal" /></label>
                <label><span>{{ $t('foodAdd.filters.kcalMax') }}</span><input v-model="filters.kcal_max" type="number" min="0" inputmode="decimal" /></label>
                <label><span>{{ $t('foodAdd.filters.carbsMax') }}</span><input v-model="filters.carbs_max" type="number" min="0" inputmode="decimal" /></label>
                <label><span>{{ $t('foodAdd.filters.fatMax') }}</span><input v-model="filters.fat_max" type="number" min="0" inputmode="decimal" /></label>
                <div class="fa-f-actions fa-f-wide">
                    <button type="button" class="fa-f-clear" @click="clearFilters()">{{ $t('foodAdd.filters.clear') }}</button>
                    <button type="submit" class="fa-f-apply">{{ $t('foodAdd.filters.apply') }}</button>
                </div>
            </form>

            <nav class="fa-tabs" role="tablist">
                <button type="button" role="tab" :class="{ on: tab === 'meals' }" @click="selectTab('meals')">{{ $t('foodAdd.tabs.meals') }}</button>
                <button type="button" role="tab" :class="{ on: tab === 'recipes' }" @click="selectTab('recipes')">{{ $t('foodAdd.tabs.recipes') }}</button>
                <button v-for="c in topCats" :key="c.id" type="button" role="tab" :class="{ on: tab === 'cat:' + c.id }" @click="selectTab('cat:' + c.id)">{{ catName(c) }}</button>
            </nav>

            <!-- In the app the finger drags the tabs side by side; the neighbour tab is a skeleton until it is chosen -->
            <SwipePager :index="tabIndex" :count="tabKeys.length" :enabled="isApp" @change="onPager">
                <template #default="{ index }">
                    <template v-if="index === tabIndex">
            <div v-if="subCats.length" class="fa-subs">
                <button type="button" :class="{ on: sub === null }" @click="selectSub(null)">{{ $t('foodAdd.allSubs') }}</button>
                <button v-for="s in subCats" :key="s.id" type="button" :class="{ on: sub === s.id }" @click="selectSub(s.id)">{{ catName(s) }}</button>
            </div>

            <!-- Meals and recipes: the ones of the user or the ones that come with WorldGym -->
            <div v-if="isTemplateTab" class="fa-seg fa-tplseg" role="tablist">
                <button type="button" role="tab" :class="{ on: tplSub === 'mine' }" @click="selectTplSub('mine')">{{ $t('foodAdd.tpl.subMine') }}</button>
                <button type="button" role="tab" :class="{ on: tplSub === 'shared' }" @click="selectTplSub('shared')">{{ $t('foodAdd.tpl.subShared') }}</button>
            </div>

            <div v-if="!isTemplateTab" class="fa-actions">
                <button v-if="isApp" type="button" class="fa-big" :disabled="scanning" @click="scanFood()">
                    <span class="fa-icon">▥</span>
                    <span>{{ $t('foodAdd.scan') }}</span>
                </button>
                <button type="button" class="fa-big" @click="openFoodForm()">
                    <span class="fa-icon">＋</span>
                    <span>{{ $t('foodAdd.newFood') }}</span>
                </button>
            </div>
            <div v-else-if="tplSub === 'mine'" class="fa-actions">
                <button type="button" class="fa-big" @click="openBuilder(null)">
                    <span class="fa-icon">＋</span>
                    <span>{{ tab === 'recipes' ? $t('foodAdd.tpl.newRecipe') : $t('foodAdd.tpl.newMeal') }}</span>
                </button>
            </div>

            <!-- Foods -->
            <template v-if="!isTemplateTab">
                <section v-if="showSuggestions">
                    <h2>{{ $t('foodAdd.suggestionsOf', { meal: $t('nutrition.meals.' + meal).toLowerCase() }) }}</h2>
                    <ul class="fa-list">
                        <li v-for="s in suggestions" :key="'s' + s.food.id">
                            <button type="button" class="fa-row" @click="openSheet(s.food, s.amount)">
                                <img v-if="s.food.image_url" class="fa-thumb" :src="s.food.image_url" alt="" loading="lazy" />
                                <span v-else class="fa-thumb fa-thumb-empty">🍽</span>
                                <span class="fa-main">
                                    <span class="fa-name">{{ s.food.name }}<check-badge v-if="addedFoods.includes(s.food.id)" /></span>
                                    <small>{{ s.amount }} {{ unitLabel(s.food) }} · {{ suggestionKcal(s) }} kcal</small>
                                </span>
                                <span class="fa-plus">+</span>
                            </button>
                        </li>
                    </ul>
                </section>

                <section v-if="tplMatches.length">
                    <h2>{{ $t('foodAdd.tpl.matches') }}</h2>
                    <ul class="fa-list">
                        <li v-for="t in tplMatches" :key="'t' + t.id">
                            <button type="button" class="fa-row" @click="openTplSheet(t)">
                                <span class="fa-thumb fa-thumb-empty">{{ t.kind === 'recipe' ? '🍲' : '🍽' }}</span>
                                <span class="fa-main">
                                    <span class="fa-name">{{ t.name }}<check-badge v-if="addedTemplates.includes(t.id)" /></span>
                                    <small>{{ t.kind === 'recipe' ? $t('foodAdd.tpl.recipe') : $t('foodAdd.tpl.meal') }} · {{ kcalLabel(t) }}<template v-if="t.shared && !t.own"> · {{ $t('foodAdd.tpl.sharedBy') }}</template></small>
                                </span>
                                <span class="fa-plus">+</span>
                            </button>
                        </li>
                    </ul>
                </section>

                <section v-if="listed.length">
                    <h2 v-if="showSuggestions || tplMatches.length">{{ $t('foodAdd.foods') }}</h2>
                    <ul class="fa-list">
                        <li v-for="f in listed" :key="f.id">
                            <SwipeRow :enabled="tab === 'mine'" :actions="isAdmin ? ['share', 'edit', 'delete'] : ['edit', 'delete']" @share="shareFood(f)" @edit="editFood(f)" @delete="removeFood(f)">
                                <button type="button" class="fa-row" @click="openSheet(f)">
                                    <img v-if="f.image_url" class="fa-thumb" :src="f.image_url" alt="" loading="lazy" />
                                    <span v-else class="fa-thumb fa-thumb-empty">🍽</span>
                                    <span class="fa-main">
                                        <span class="fa-name">{{ f.name }}<check-badge v-if="addedFoods.includes(f.id)" /></span>
                                        <small>{{ f.kcal_100 }} kcal · {{ perLabel(f) }}<template v-if="f.brand"> · {{ f.brand }}</template><em v-if="isNatural(f)" class="fa-natural"> · {{ $t('foodAdd.natural') }}</em></small>
                                    </span>
                                    <span class="fa-plus">+</span>
                                </button>
                            </SwipeRow>
                        </li>
                    </ul>
                </section>

                <skeleton-block v-if="loading && !foods.length" :rows="5" height="3.4rem" />
                <p v-if="!loading && !foods.length && !(tab === 'all' && (query.trim().length >= 2 || filtersActive))" class="muted">{{ tab === 'mine' && !query.trim() ? $t('foodAdd.emptyMine') : $t('foodAdd.empty') }}</p>
                <button v-if="hasMore" type="button" class="fa-more" :disabled="loading" @click="loadFoods(false)">{{ $t('foodAdd.more') }}</button>

                <section v-if="tab === 'all' && (query.trim().length >= 2 || filtersActive) && !loading" class="fa-off">
                    <h2 v-if="offShown.length || offSearching">{{ $t('foodAdd.offHeading') }}</h2>
                    <p v-if="offSearching" class="muted fa-loading"><span class="fa-spin"></span>{{ $t('foodAdd.searching') }}</p>
                    <div ref="offEnd" class="fa-end"></div>
                    <p v-if="offFailed && !offSearching" class="muted">{{ $t('nutrition.off.unavailable') }}</p>
                    <p v-if="offSearched && !offResults.length && !offSearching && !foods.length" class="muted">{{ $t('foodAdd.offNone') }}</p>
                    <button v-if="scannedCode" type="button" class="fa-link-btn" @click="openLink()">{{ $t('foodAdd.link.button') }}</button>
                    <ul v-if="offShown.length" class="fa-list">
                        <li v-for="p in offShown" :key="p.code">
                            <button type="button" class="fa-row" :class="{ 'fa-busy': offPicking === p.code }" :disabled="offSaving" @click="pickOff(p)">
                                <img v-if="p.image" class="fa-thumb" :src="p.image" alt="" loading="lazy" />
                                <span v-else class="fa-thumb fa-thumb-empty">🍽</span>
                                <span class="fa-main">
                                    <span class="fa-name">{{ p.name }}</span>
                                    <small v-if="offPicking === p.code">{{ $t('foodAdd.loadingFood') }}</small>
                                    <small v-else>{{ p.kcal_100 }} kcal · {{ $t('foodAdd.per100', { unit: p.unit }) }}<template v-if="p.brand"> · {{ p.brand }}</template></small>
                                </span>
                                <span v-if="offPicking === p.code" class="fa-spin"></span>
                                <span v-else class="fa-plus">+</span>
                            </button>
                        </li>
                    </ul>
                </section>
            </template>

            <!-- Meals and recipes -->
            <template v-else>
                <ul v-if="templates.length" class="fa-list">
                    <li v-for="t in templates" :key="t.id" class="fa-tpl">
                        <button type="button" class="fa-row" @click="openTplSheet(t)">
                            <span class="fa-main">
                                <span class="fa-name">{{ t.name }}<check-badge v-if="addedTemplates.includes(t.id)" /></span>
                                <small>{{ kcalLabel(t) }} · {{ $t('foodAdd.tpl.items', { n: t.items.length }) }}<template v-if="t.shared"> · {{ t.own ? $t('foodAdd.tpl.shared') : $t('foodAdd.tpl.sharedBy') }}</template></small>
                            </span>
                            <span class="fa-plus">+</span>
                        </button>
                        <button v-if="isAdmin && t.own && !t.shared" type="button" class="fa-edit" :aria-label="$t('foodAdd.share.short')" @click="shareTemplate(t)">🌐</button>
                        <button v-if="t.own" type="button" class="fa-edit" :aria-label="$t('foodAdd.tpl.edit')" @click="openBuilder(t)">✎</button>
                    </li>
                </ul>
                <p v-else-if="!loading" class="muted">{{ tplEmpty }}</p>
            </template>
                    </template>
                    <skeleton-block v-else :rows="6" height="3.4rem" />
                </template>
            </SwipePager>

            <!-- Link a scanned barcode to a food the user already has -->
            <div v-if="link" class="fa-backdrop" @click.self="link = null">
                <div class="fa-sheet" role="dialog" aria-modal="true">
                    <h2>{{ $t('foodAdd.link.title') }}</h2>
                    <p class="muted">{{ $t('foodAdd.link.hint', { code: scannedCode }) }}</p>
                    <input v-model="link.query" type="search" class="fa-link-input" :placeholder="$t('foodAdd.search')" @input="onLinkQuery()" />
                    <ul class="fa-list">
                        <li v-for="f in link.items" :key="f.id">
                            <button type="button" class="fa-row" :disabled="link.busy" @click="pickLink(f)">
                                <span class="fa-main">
                                    <span class="fa-name">{{ f.name }}</span>
                                    <small>{{ f.kcal_100 }} kcal · {{ perLabel(f) }}<template v-if="f.brand"> · {{ f.brand }}</template></small>
                                </span>
                                <span class="fa-plus">+</span>
                            </button>
                        </li>
                    </ul>
                    <p v-if="!link.items.length" class="muted">{{ $t('foodAdd.empty') }}</p>
                    <button type="button" class="fa-more" @click="link = null">{{ $t('foodAdd.link.cancel') }}</button>
                </div>
            </div>

            <!-- New food: a sheet, so it opens in sight whatever the length of the list -->
            <div v-if="foodForm" class="fa-backdrop" @click.self="foodForm = null">
                <div class="fa-sheet" role="dialog" aria-modal="true">
                    <h2>{{ foodForm.food ? $t('nutrition.foods.edit') : $t('foodAdd.newFood') }}</h2>
                    <FoodForm class="fa-foodform" :food="foodForm.food" :presetName="foodForm.preset" :presetCode="foodForm.code" @saved="onFoodSaved" @cancel="foodForm = null" />
                </div>
            </div>

            <!-- Amount of a food -->
            <div v-if="sheet" class="fa-backdrop" @click.self="sheet = null">
                <div class="fa-sheet" role="dialog" aria-modal="true">
                    <img v-if="sheet.food.image_url" class="fa-photo" :src="sheet.food.image_url" alt="" />
                    <h2>{{ sheet.food.name }}</h2>
                    <p v-if="sheet.food.brand" class="muted">{{ sheet.food.brand }}</p>
                    <label class="fa-field">
                        <span>{{ $t('foodAdd.meal') }}</span>
                        <select v-model="meal">
                            <option v-for="m in meals" :key="m" :value="m">{{ $t('nutrition.meals.' + m) }}</option>
                        </select>
                    </label>
                    <label class="fa-field">
                        <span>{{ $t('foodAdd.sheet.quantity') }} ({{ unitLabel(sheet.food) }})</span>
                        <input type="number" inputmode="decimal" min="0" step="any" v-model="sheet.amount" @keyup.enter="confirmSheet()" />
                    </label>
                    <div class="fa-ringrow">
                        <svg class="fa-ring" viewBox="0 0 64 64" aria-hidden="true">
                            <circle class="bg" cx="32" cy="32" r="26" />
                            <circle v-for="seg in ringSegs" :key="seg.key" :class="seg.key" cx="32" cy="32" r="26" :stroke-dasharray="seg.dash" :stroke-dashoffset="seg.offset" transform="rotate(-90 32 32)" />
                        </svg>
                        <div class="fa-ringkcal"><b><animated-number :value="sheetMacros.kcal" :duration="350" /></b><small>{{ $t('foodAdd.sheet.kcal') }}</small></div>
                        <div class="fa-split">
                            <div v-for="s in macroSplit" :key="s.key" :class="s.key">
                                <small class="fa-pct">{{ s.pct }}%</small>
                                <b>{{ s.grams ?? '—' }} g</b>
                                <small>{{ $t('foodAdd.sheet.' + s.key) }}</small>
                            </div>
                        </div>
                    </div>
                    <div v-if="goalBars.length" class="fa-goals">
                        <h3>{{ $t('foodAdd.sheet.goalsTitle') }}</h3>
                        <div v-for="b in goalBars" :key="b.key" class="fa-goal" :class="[b.key, { over: b.over }]">
                            <div class="fa-goal-text"><span>{{ $t('foodAdd.sheet.' + b.key) }}</span><span>{{ b.value }} / {{ b.goal }} {{ b.unit }} · {{ b.total }}%</span></div>
                            <div class="fa-goal-track"><div class="eaten" v-grow="b.pctEaten"></div><div class="add" v-grow="b.pctAdd"></div></div>
                        </div>
                    </div>
                    <div class="fa-sheet-actions">
                        <button type="button" class="btn-link" @click="sheet = null">{{ $t('nutrition.cancel') }}</button>
                        <button type="button" class="btn" :disabled="saving || factor <= 0" @click="confirmSheet()">{{ $t('foodAdd.sheet.add') }}</button>
                    </div>
                </div>
            </div>

            <!-- Servings of a meal or recipe -->
            <div v-if="tplSheet" class="fa-backdrop" @click.self="tplSheet = null">
                <div class="fa-sheet" role="dialog" aria-modal="true">
                    <h2>{{ tplSheet.t.name }}</h2>
                    <p class="muted">{{ kcalLabel(tplSheet.t) }} · {{ $t('foodAdd.tpl.items', { n: tplSheet.t.items.length }) }}</p>

                    <!-- Macros of a serving (of the whole meal) -->
                    <div class="fa-tplmacros">
                        <div v-for="m in tplMacros(tplSheet.t)" :key="m.key" :class="m.key">
                            <b>{{ m.grams ?? '—' }}<small v-if="m.grams !== null"> g</small></b>
                            <small>{{ $t('foodAdd.sheet.' + m.key) }}</small>
                        </div>
                    </div>

                    <!-- What goes in it: the amount of each food and what it adds, so the kcal of a serving can be followed -->
                    <details class="fa-steps fa-ingredients" open v-if="tplSheet.t.items.length">
                        <summary>{{ $t('foodAdd.tpl.ingredients') }}<small v-if="tplSheet.t.kind === 'recipe'"> · {{ $t('foodAdd.tpl.forServings', { n: tplSheet.t.servings }) }}</small></summary>
                        <ul>
                            <li v-for="(it, i) in tplSheet.t.items" :key="i">
                                <span class="fa-ing-name">{{ it.name }}<small v-if="it.amount"> {{ it.amount }} {{ unitLabel({ unit: it.unit ?? 'g' }) }}</small></span>
                                <b>{{ it.kcal }} kcal</b>
                            </li>
                            <li v-if="tplSheet.t.kind === 'recipe'" class="fa-ing-total">
                                <span class="fa-ing-name">{{ tplTotalKcal(tplSheet.t) }} kcal ÷ {{ tplSheet.t.servings }} {{ $t('foodAdd.tpl.servingsWord') }}</span>
                                <b>{{ tplSheet.t.kcal }} kcal {{ $t('foodAdd.tpl.perServing') }}</b>
                            </li>
                        </ul>
                    </details>

                    <!-- How a recipe is made (the shared ones come with their steps) -->
                    <details class="fa-steps" v-if="tplSheet.t.steps?.length">
                        <summary>{{ $t('foodAdd.tpl.steps') }}</summary>
                        <ol><li v-for="(step, i) in tplSheet.t.steps" :key="i">{{ step }}</li></ol>
                    </details>
                    <label class="fa-field">
                        <span>{{ $t('foodAdd.meal') }}</span>
                        <select v-model="meal">
                            <option v-for="m in meals" :key="m" :value="m">{{ $t('nutrition.meals.' + m) }}</option>
                        </select>
                    </label>
                    <label v-if="byGrams(tplSheet.t)" class="fa-field">
                        <span>{{ $t('foodAdd.tpl.gramsEaten') }}</span>
                        <input type="number" inputmode="decimal" min="1" max="20000" step="any" v-model="tplSheet.grams" @keyup.enter="confirmTpl()" />
                        <small v-if="gramsPreview" class="muted">{{ gramsPreview.kcal }} kcal · {{ gramsPreview.protein }} g {{ $t('foodAdd.sheet.protein').toLowerCase() }} · {{ $t('foodAdd.tpl.ofTotal', { g: tplSheet.t.total_weight_g }) }}</small>
                    </label>
                    <label v-else class="fa-field">
                        <span>{{ tplSheet.t.kind === 'recipe' ? $t('foodAdd.tpl.servingsEaten') : $t('foodAdd.tpl.multiplier') }}</span>
                        <input type="number" inputmode="decimal" min="0.1" max="100" step="any" v-model="tplSheet.servings" @keyup.enter="confirmTpl()" />
                    </label>
                    <div class="fa-sheet-actions">
                        <button type="button" class="btn-link" @click="tplSheet = null">{{ $t('nutrition.cancel') }}</button>
                        <button type="button" class="btn" :disabled="saving" @click="confirmTpl()">{{ $t('foodAdd.tpl.eat') }}</button>
                    </div>
                </div>
            </div>

            <!-- Builder of a meal or recipe -->
            <div v-if="builder" class="fa-backdrop" @click.self="builder = null">
                <div class="fa-sheet fa-builder" role="dialog" aria-modal="true">
                    <h2>{{ builder.id ? $t('foodAdd.tpl.edit') : (builder.kind === 'recipe' ? $t('foodAdd.tpl.newRecipe') : $t('foodAdd.tpl.newMeal')) }}</h2>
                    <label class="fa-field">
                        <span>{{ $t('foodAdd.tpl.name') }}</span>
                        <input type="text" maxlength="150" v-model="builder.name" />
                    </label>
                    <div class="fa-two">
                        <label class="fa-field">
                            <span>{{ $t('foodAdd.tpl.kind') }}</span>
                            <select v-model="builder.kind">
                                <option value="meal">{{ $t('foodAdd.tpl.kindMeal') }}</option>
                                <option value="recipe">{{ $t('foodAdd.tpl.kindRecipe') }}</option>
                            </select>
                        </label>
                        <label v-if="builder.kind === 'recipe'" class="fa-field">
                            <span>{{ $t('foodAdd.tpl.servings') }}</span>
                            <input type="number" inputmode="decimal" min="0.5" max="100" step="any" v-model="builder.servings" />
                        </label>
                    </div>

                    <label v-if="builder.kind === 'recipe'" class="fa-field">
                        <span>{{ $t('foodAdd.tpl.weight') }}</span>
                        <input type="number" inputmode="decimal" min="1" max="100000" step="any" v-model="builder.weight" :placeholder="builderWeightSum ? String(builderWeightSum) : ''" />
                        <small class="muted">{{ $t('foodAdd.tpl.weightHint') }}</small>
                    </label>

                    <h3>{{ $t('foodAdd.tpl.foods') }} <small class="muted">· {{ builderKcal }} kcal{{ builder.kind === 'recipe' ? ' ' + $t('foodAdd.tpl.perServing') : '' }}</small></h3>
                    <ul v-if="builder.items.length" class="fa-items">
                        <li v-for="(it, i) in builder.items" :key="i">
                            <span class="fa-name">{{ it.name }}</span>
                            <small>{{ it.kcal }} kcal</small>
                            <button type="button" class="fa-edit" :aria-label="$t('nutrition.delete')" @click="removeBuilderItem(i)">✕</button>
                        </li>
                    </ul>
                    <p v-else class="muted">{{ $t('foodAdd.tpl.noItems') }}</p>

                    <SearchInput v-model="bQuery" @input="onBuilderQuery()" :placeholder="$t('foodAdd.tpl.searchFood')" />
                    <ul v-if="bResults.length && !bPick" class="fa-list fa-mini">
                        <li v-for="f in bResults" :key="f.id">
                            <button type="button" class="fa-row" @click="pickBuilderFood(f)">
                                <span class="fa-main"><span class="fa-name">{{ f.name }}</span><small>{{ f.kcal_100 }} kcal · {{ perLabel(f) }}</small></span>
                                <span class="fa-plus">+</span>
                            </button>
                        </li>
                    </ul>
                    <div v-if="bPick" class="fa-pick">
                        <strong>{{ bPick.food.name }}</strong>
                        <label class="fa-field">
                            <span>{{ $t('foodAdd.sheet.quantity') }} ({{ unitLabel(bPick.food) }})</span>
                            <input type="number" inputmode="decimal" min="0" step="any" v-model="bPick.amount" @keyup.enter="addBuilderItem()" />
                        </label>
                        <button type="button" class="btn" @click="addBuilderItem()">{{ $t('foodAdd.sheet.addToMeal') }}</button>
                    </div>
                    <button type="button" class="btn-link fa-newfood" @click="bFoodForm = { preset: bQuery.trim() }">+ {{ $t('foodAdd.tpl.newFoodHere') }}</button>
                    <button type="button" class="btn-link fa-import" @click="importMeal()">⎘ {{ $t('foodAdd.tpl.importMeal') }}</button>

                    <label v-if="builder.kind === 'recipe'" class="fa-field">
                        <span>{{ $t('foodAdd.tpl.stepsField') }}</span>
                        <textarea rows="5" maxlength="8000" v-model="builder.steps" :placeholder="$t('foodAdd.tpl.stepsHint')"></textarea>
                    </label>

                    <p v-if="!builderValid" class="muted">{{ $t('foodAdd.tpl.hintName') }}</p>
                    <div class="fa-sheet-actions">
                        <button v-if="builder.id" type="button" class="btn-link fa-danger" @click="deleteBuilder()">{{ $t('foodAdd.tpl.delete') }}</button>
                        <button type="button" class="btn-link" @click="builder = null">{{ $t('foodAdd.tpl.cancel') }}</button>
                        <button type="button" class="btn" :disabled="saving || !builderValid" @click="saveBuilder()">{{ $t('foodAdd.tpl.save') }}</button>
                    </div>
                </div>
            </div>
            </template>

            <!-- A food that is not in the catalog yet, made while building a meal or recipe: it goes straight to the amount -->
            <div v-if="bFoodForm" class="fa-backdrop" @click.self="bFoodForm = null">
                <div class="fa-sheet" role="dialog" aria-modal="true">
                    <h2>{{ $t('foodAdd.newFood') }}</h2>
                    <FoodForm class="fa-foodform" :food="null" :presetName="bFoodForm.preset" presetCode="" @saved="onBuilderFoodSaved" @cancel="bFoodForm = null" />
                </div>
            </div>
        </div>
    </AppPage>
</template>

<script lang="ts" src="./food-add.ts"></script>
<style lang="scss" src="./food-add.scss"></style>
