import { http, OfflineQueue, translate } from "lib"
import userStore from "./userStore";

// The notifications (push and bell) are written by the server in the language it has for the user: keep it the one the app is in
let localeSynced = false;
function syncLocale(user: any) {
    const lang = translate.currentLanguage;
    if (localeSynced || !lang || user?.locale === lang) return;
    localeSynced = true;
    http.put('/account/locale', { locale: lang }).promise().catch(() => { localeSynced = false; });
}

export default {

    isLoggedIn: () => new Promise((resolve, reject) => {
        const token = http.token.get();
        if (!token) {
            return reject();
        }
        resolve(true);
    }),

    fetchUserData: () => new Promise((resolve, reject) => {
        http.get('/userdata')
        .then(response => {
            userStore.data = response;
            syncLocale(response);
            resolve(response);
        })
        .catch(reject)
    }),

    // Height, weight and gender are asked once on an intermediate screen
    needsProfile: (user: any): boolean => !user?.height_cm || !user?.weight_kg || !user?.gender,

    login: (username: string, password: string) => new Promise((resolve, reject) => {
        http.post('/auth/login')
        .data({ username, password })
        .then(response => {
            if (response.access) {
                http.token.setInStorage(`Bearer ${response.access}`, response.refresh);
            }
            resolve(response);
        })
        .catch(reject)
    }),

    logout: () => {
        http.token.remove();
        // Changes still waiting to be sent belong to this user
        OfflineQueue.clear();
        userStore.data = null;
    }

}
