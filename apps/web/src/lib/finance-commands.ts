import { ApiError } from './api';
type Pending = {
    path: string;
    body: Record<string, unknown>;
};
// An uncertain result is retried with the SAME immutable payload and key. No
// optimistic money, background rebase, persistent browser cache or second save.
export class FinanceCommands {
    busy = false;
    uncertain = false;
    error = '';
    last: Pending | null = null;
    constructor(private send: (path: string, body: Record<string, unknown>) => Promise<unknown>, private changed: () => void, private saved: (result: unknown) => void) { }
    get blocked() { return this.busy || this.uncertain; }
    async run(path: string, data: Record<string, unknown>) { if (this.blocked)
        return; this.last = { path, body: JSON.parse(JSON.stringify({ ...data, key: crypto.randomUUID() })) }; await this.attempt(); }
    async retry() { if (this.busy || !this.last)
        return; await this.attempt(); }
    private async attempt() { if (!this.last)
        return; this.busy = true; this.error = ''; this.changed(); try {
        const result = await this.send(this.last.path, this.last.body);
        this.last = null;
        this.uncertain = false;
        this.busy = false;
        this.saved(result);
    }
    catch (e) {
        this.error = e instanceof Error ? e.message : 'Amal tasdiqlanmadi.';
        this.uncertain = !(e instanceof ApiError && e.status !== undefined && [400, 401, 403, 404, 409, 410, 413, 422, 429].includes(e.status));
        this.busy = false;
    } this.changed(); }
    reset() { if (this.blocked)
        return; this.last = null; this.error = ''; this.changed(); }
}
