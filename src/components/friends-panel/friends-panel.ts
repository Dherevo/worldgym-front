import { Component, Vue, toNative } from "vue-facing-decorator";
import { http, App, translate } from "lib";

interface Person { friendship_id: number; id: string; name: string; nickname: string }

// Friends of the user: who they are, requests received (accept or decline) and sent, and a box to ask someone new
@Component({})
class FriendsPanel extends Vue {

    friends: Person[] = [];
    incoming: Person[] = [];
    outgoing: Person[] = [];
    loaded = false;
    who = '';
    busy = false;

    created() {
        this.load();
    }

    load() {
        http.get('/friends')
        .then((res: any) => {
            this.friends = res.friends ?? [];
            this.incoming = res.incoming ?? [];
            this.outgoing = res.outgoing ?? [];
        })
        .catch(() => App.notification(translate.get('friends.errors.load')).setType('error').show())
        .finally(() => { this.loaded = true; });
    }

    add() {
        const user = this.who.trim();
        if (!user || this.busy) return;
        this.busy = true;
        http.post('/friends').data({ user })
        .then((res: any) => {
            this.who = '';
            App.notification(translate.get(res.status === 'accepted' ? 'friends.nowFriends' : 'friends.sent')).show();
            this.load();
        })
        .catch((e: any) => {
            const map: Record<string, string> = { 'user.notFound': 'notFound', 'user.self': 'self', 'friend.already': 'already', 'friend.pending': 'pending' };
            App.notification(translate.get('friends.errors.' + (map[e?.data?.error] ?? 'generic'))).setType('error').show();
        })
        .finally(() => { this.busy = false; });
    }

    accept(p: Person) {
        http.put(`/friends/${p.friendship_id}/accept`)
        .then(() => this.load())
        .catch(() => App.notification(translate.get('friends.errors.generic')).setType('error').show());
    }

    // Decline, cancel a request sent or remove a friend
    remove(p: Person, ask: boolean) {
        const go = () => http.delete(`/friends/${p.friendship_id}`)
            .then(() => this.load())
            .catch(() => App.notification(translate.get('friends.errors.generic')).setType('error').show());
        if (!ask) { go(); return; }
        App.confirm(translate.get('friends.confirmRemove', { name: p.name })).then((ok: boolean) => { if (ok) go(); });
    }
}
export default toNative(FriendsPanel);
