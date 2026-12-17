import type { EconomyTransaction } from './economy';

// Only append, reload and trim may change the ledger. Rows contain scalar
// fields only. An unsuccessful save can retry exactly the same snapshot.
export class TransactionHistory {
  #rows: EconomyTransaction[];
  #encoded = '';
  #count = 0;

  constructor(public nextId = 1, rows: EconomyTransaction[] = []) {
    this.#rows = rows.map(row => Object.freeze(row));
  }

  get transactions(): readonly EconomyTransaction[] { return this.#rows; }

  append(row: EconomyTransaction, retain: number): void {
    this.#rows.push(Object.freeze(row));
    if (this.#rows.length > 2 * retain) {
      this.#rows = this.#rows.slice(-retain);
      this.#count = 0;
      this.#encoded = '';
    }
  }

  toJSON() {
    return { nextId: this.nextId, transactions: this.#rows };
  }

  encode(): string {
    while (this.#count < this.#rows.length) {
      const row = JSON.stringify(this.#rows[this.#count]);
      this.#encoded += (this.#count ? ',' : '') + row;
      this.#count++;
    }
    return '{"nextId":' + JSON.stringify(this.nextId) + ',"transactions":[' + this.#encoded + ']}';
  }
}
