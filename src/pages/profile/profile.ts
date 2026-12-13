import { Component, Vue, toNative } from "vue-facing-decorator";
import { http, App, translate } from "lib";
import auth from "@/modules/auth";
import userStore from "@/modules/userStore";
import MeasurementsPage from "@/pages/measurements/measurements.vue";
import AccountSettings from "@/components/account-settings/account-settings.vue";
import GoalCard from "@/components/goal-card/goal-card.vue";
import EnergyCard from "@/components/energy-card/energy-card.vue";
import UserAvatar from "@/components/user-avatar/user-avatar.vue";
import { isApp } from "@/modules/platform";
import AppPreferences from "@/components/app-preferences/app-preferences.vue";
import BackButton from "@/components/back-button/back-button.vue";
import PushSettings from "@/components/push-settings/push-settings.vue";
import FriendsPanel from "@/components/friends-panel/friends-panel.vue";

@Component({ components: { MeasurementsPage, AccountSettings, EnergyCard, GoalCard, UserAvatar, AppPreferences, PushSettings, FriendsPanel, BackButton } })
class ProfilePage extends Vue {

    readonly isApp = isApp;
    readonly genders = ['female', 'male', 'other'];

    // The profile is a menu of sub pages (/profile/:section). Reminders and app preferences only exist in the app
    get menu(): { key: string }[] {
        const all = ['personal', 'goals', 'body', 'friends', 'reminders', 'account', 'app'];
        return all.filter(k => isApp || (k !== 'reminders' && k !== 'app')).map(key => ({ key }));
    }

    // '' = the menu. /measurements (an old link) opens the body section
    get section(): string {
        if ((this as any).$route.path.startsWith('/measurements')) return 'body';
        const s = this.param('section');
        return this.menu.some(m => m.key === s) ? s : '';
    }

    height = '';
    weight = '';
    gender = '';
    birthDate = '';
    readonly today = new Date().toISOString().slice(0, 10);
    saving = false;

    // Equipment at home, for the home sessions the recommender proposes
    equipments: any[] = [];
    homeIds: number[] = [];
    savingEquipment = false;

    created() {
        // The layout may still be fetching the user on a fresh load
        (userStore.data ? Promise.resolve() : auth.fetchUserData())
        .then(() => this.fill())
        .catch(() => {});

        http.get('/equipment').data({ pageSize: 100 })
        .then((res: any) => { this.equipments = res.items ?? []; })
        .catch(() => {});
    }

    fill() {
        const user = userStore.data;
        this.height = user?.height_cm ? String(user.height_cm) : '';
        this.weight = user?.weight_kg ? String(user.weight_kg) : '';
        this.gender = user?.gender ?? '';
        this.birthDate = user?.birth_date ?? '';
        this.homeIds = [...(user?.home_equipment ?? [])];
    }

    uploadingPhoto = false;

    get photoUrl(): string | null {
        return userStore.data?.avatar_url ?? null;
    }

    get nickname(): string {
        return userStore.data?.nickname || userStore.data?.name || '';
    }

    uploadPhoto(e: Event) {
        const input = e.target as HTMLInputElement;
        const file = input.files?.[0];
        input.value = '';
        if (!file || this.uploadingPhoto) return;
        this.uploadingPhoto = true;
        http.post('/account/avatar').setDataFormat('formData').data({ avatar: file })
        .then((user: any) => { if (userStore.data) Object.assign(userStore.data, user); })
        .catch(() => App.notification(translate.get('profile.photoError')).setType('error').show())
        .finally(() => { this.uploadingPhoto = false; });
    }

    removePhoto() {
        this.uploadingPhoto = true;
        http.delete('/account/avatar')
        .then((user: any) => { if (userStore.data) Object.assign(userStore.data, user); })
        .catch(() => App.notification(translate.get('profile.photoError')).setType('error').show())
        .finally(() => { this.uploadingPhoto = false; });
    }

    toggleHome(id: number) {
        this.homeIds = this.homeIds.includes(id) ? this.homeIds.filter(i => i !== id) : [...this.homeIds, id];
    }

    saveEquipment() {
        if (this.savingEquipment) return;
        this.savingEquipment = true;
        http.put('/account/home-equipment').data({ equipment_ids: this.homeIds })
        .then((user: any) => {
            if (userStore.data) Object.assign(userStore.data, user);
            App.notification(translate.get('recommendation.homeEquipment.saved')).setType('success').show();
        })
        .catch(() => App.notification(translate.get('recommendation.homeEquipment.error')).setType('error').show())
        .finally(() => { this.savingEquipment = false; });
    }

    get valid(): boolean {
        const h = Number(this.height);
        const w = Number(this.weight);
        return h >= 100 && h <= 250 && w >= 30 && w <= 300 && !!this.gender;
    }

    save() {
        if (this.saving || !this.valid) return;
        this.saving = true;
        http.put('/account/profile')
        .data({ height_cm: Math.round(Number(this.height)), weight_kg: Number(this.weight), gender: this.gender, birth_date: this.birthDate })
        .then((user: any) => {
            // Update in place: the layout holds a reference to this same object, and the
            // cycle menu entry depends on the gender
            if (userStore.data) Object.assign(userStore.data, user);
            else userStore.data = user;
            this.fill();
            App.notification(translate.get('profile.saved')).setType('success').show();
        })
        .catch(() => App.notification(translate.get('profile.error')).setType('error').show())
        .finally(() => { this.saving = false; });
    }
}
export default toNative(ProfilePage);
