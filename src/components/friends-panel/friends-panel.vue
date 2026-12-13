<template>
    <section class="friends-panel">
        <div class="card fp-card">
            <h2>{{ $t('friends.title') }}</h2>
            <p class="sub">{{ $t('friends.sub') }}</p>
            <form class="fp-add" @submit.prevent="add()">
                <input type="text" v-model="who" maxlength="150" autocapitalize="none" :placeholder="$t('friends.addPlaceholder')" :aria-label="$t('friends.addLabel')" />
                <button type="submit" class="btn" :disabled="busy || !who.trim()">{{ $t('friends.add') }}</button>
            </form>
        </div>

        <div class="card fp-card" v-if="incoming.length">
            <h3>{{ $t('friends.incoming') }}</h3>
            <ul class="fp-list">
                <li v-for="p in incoming" :key="p.friendship_id">
                    <span class="fp-name">{{ p.name }}<small>@{{ p.nickname }}</small></span>
                    <button type="button" class="btn" @click="accept(p)">{{ $t('friends.accept') }}</button>
                    <button type="button" class="btn-link" @click="remove(p, false)">{{ $t('friends.decline') }}</button>
                </li>
            </ul>
        </div>

        <div class="card fp-card" v-if="loaded">
            <h3>{{ $t('friends.mine') }}</h3>
            <ul class="fp-list" v-if="friends.length">
                <li v-for="p in friends" :key="p.friendship_id">
                    <span class="fp-name">{{ p.name }}<small>@{{ p.nickname }}</small></span>
                    <button type="button" class="btn-link" @click="remove(p, true)">{{ $t('friends.remove') }}</button>
                </li>
            </ul>
            <p v-else class="sub">{{ $t('friends.empty') }}</p>
        </div>

        <div class="card fp-card" v-if="outgoing.length">
            <h3>{{ $t('friends.outgoing') }}</h3>
            <ul class="fp-list">
                <li v-for="p in outgoing" :key="p.friendship_id">
                    <span class="fp-name">{{ p.name }}<small>@{{ p.nickname }}</small></span>
                    <button type="button" class="btn-link" @click="remove(p, false)">{{ $t('friends.cancel') }}</button>
                </li>
            </ul>
        </div>
    </section>
</template>

<script lang="ts" src="./friends-panel.ts"></script>
<style lang="scss" src="./friends-panel.scss"></style>
