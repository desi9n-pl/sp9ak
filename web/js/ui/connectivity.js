import { SILENT } from '../services/sound.js';

/** Tells the user when the connection drops or returns, and wakes the external AI. */
export function watchConnectivity({ toast, ai, sound = SILENT, isOfflineMode = () => false }) {
    window.addEventListener('offline', () => {
        // in the offline mode nothing depends on the connection
        if (isOfflineMode()) return;
        sound.play('warning');
        toast.show('Brak internetu – dyktowanie i zewnętrzne AI chwilowo niedostępne', 4000);
        ai.external.reportOffline();
    });
    window.addEventListener('online', () => {
        if (isOfflineMode()) return;
        sound.play('success');
        toast.show('Połączenie wróciło', 2000);
        ai.reconnect();
    });
}
