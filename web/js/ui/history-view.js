import { SILENT } from '../services/sound.js';
import { byId } from './dom.js';

const PREVIEW_LENGTH = 80;
const TIME_FORMAT = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };

/** Session history panel. Emits nothing: picking a session calls `onSelect(text, id)`. */
export class HistoryView {
    constructor({ history, onSelect, sound = SILENT }) {
        this.history = history;
        this.sound = sound;
        this.onSelect = onSelect;
        this.shown = new Map(); // id -> which revision is on display (0 = newest)
        this.list = byId('historyList');
        this.empty = byId('historyEmpty');
        byId('clearAllBtn').addEventListener('click', () => {
            if (!confirm('Usunąć wszystkie sesje z historii?')) return;
            history.clear();
            sound.play('remove');
        });
        history.on('change', () => this.render());
    }

    render() {
        this.list.replaceChildren(...this.history.items.map(session => this.#item(session)));
        this.empty.hidden = this.history.items.length > 0;
    }

    #item(session) {
        const { id } = session;
        const versions = [{ ts: session.ts, text: session.text }, ...(session.revisions ?? [])];
        const index = Math.min(this.shown.get(id) ?? 0, versions.length - 1);
        const { ts, text } = versions[index];
        const item = document.createElement('div');
        item.className = 'sess-item';

        const time = document.createElement('span');
        time.className = 'sess-time';
        time.textContent = new Date(ts).toLocaleString('pl-PL', TIME_FORMAT);

        const preview = document.createElement('span');
        preview.className = 'sess-preview';
        preview.textContent = text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text;

        const body = document.createElement('button');
        body.type = 'button';
        body.className = 'sess-body';
        body.addEventListener('click', () => this.onSelect(text, id));
        body.append(time, preview);

        const remove = document.createElement('button');
        remove.className = 'btn-bare sess-del';
        remove.title = 'Usuń sesję';
        remove.setAttribute('aria-label', 'Usuń sesję');
        remove.textContent = '×';
        remove.addEventListener('click', event => {
            event.stopPropagation();
            this.history.remove(id);
            this.sound.play('remove');
        });

        item.append(body);
        if (versions.length > 1) item.append(this.#stepper(id, index, versions.length));
        item.append(remove);
        return item;
    }

    /** "‹ 2/5 ›": walks through the revisions of one note; the number is the revision, counted from the oldest. */
    #stepper(id, index, count) {
        const step = (label, title, to) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn-bare sess-step';
            button.title = title;
            button.setAttribute('aria-label', title);
            button.textContent = label;
            button.disabled = to < 0 || to >= count;
            button.addEventListener('click', event => {
                event.stopPropagation();
                this.shown.set(id, to);
                this.sound.play('select');
                this.render();
            });
            return button;
        };
        const position = document.createElement('span');
        position.className = 'sess-count';
        position.textContent = `${count - index}/${count}`;
        position.title = `Wersja ${count - index} z ${count}`;
        const wrap = document.createElement('span');
        wrap.className = 'sess-stepper';
        wrap.append(step('‹', 'Starsza wersja', index + 1), position, step('›', 'Nowsza wersja', index - 1));
        return wrap;
    }
}
