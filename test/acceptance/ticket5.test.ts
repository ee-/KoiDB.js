import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../../src/index.js';
import type { Collection, Database } from '../../src/index.js';

type Rec = {
  readonly id: string | number;
  name?: string;
  n?: number | null;
  b?: boolean;
};

type Any = Record<string, unknown>;

function newCollection(db: Database = createDb(), name = 'orders'): Collection<Rec> {
  return db.createCollection<Rec>(name);
}

function assertPlainThrow(fn: () => unknown): void {
  assert.throws(fn, (err: unknown) => err instanceof Error);
}

describe('collections', () => {
  it('throws when a collection name is duplicated in the same database', () => {
    const db = createDb();
    db.createCollection<Rec>('orders');
    assertPlainThrow(() => db.createCollection<Rec>('orders'));
  });

  it('keeps same-named collections in different databases isolated', () => {
    const a = newCollection(createDb());
    const b = newCollection(createDb());
    a.insert({ id: 1, name: 'a' });
    assert.equal(b.get(1), undefined);
    b.insert({ id: 1, name: 'b' });
    assert.equal(a.get(1)?.name, 'a');
    assert.equal(b.get(1)?.name, 'b');
  });

  it('keeps differently named collections in one database isolated', () => {
    const db = createDb();
    const orders = newCollection(db, 'orders');
    const users = newCollection(db, 'users');
    orders.insert({ id: 'x', name: 'order' });
    assert.equal(users.get('x'), undefined);
    users.insert({ id: 'x', name: 'user' });
    assert.equal(orders.get('x')?.name, 'order');
    assert.equal(users.get('x')?.name, 'user');
  });

  it('allows the same name in a database after a different name was created', () => {
    const db = createDb();
    newCollection(db, 'a');
    assert.doesNotThrow(() => newCollection(db, 'b'));
  });
});

describe('keys', () => {
  it('throws on duplicate key and keeps the original record', () => {
    const c = newCollection();
    c.insert({ id: 'k', name: 'first' });
    assertPlainThrow(() => c.insert({ id: 'k', name: 'second' }));
    assert.equal(c.get('k')?.name, 'first');
  });

  it('treats string "1" and number 1 as distinct keys', () => {
    const c = newCollection();
    c.insert({ id: '1', name: 'str' });
    assert.equal(c.get(1), undefined);
    c.insert({ id: 1, name: 'num' });
    assert.equal(c.get('1')?.name, 'str');
    assert.equal(c.get(1)?.name, 'num');
  });

  it('rejects numeric 1 after string "1" only when same type repeats', () => {
    const c = newCollection();
    c.insert({ id: 1, name: 'num' });
    assertPlainThrow(() => c.insert({ id: 1, name: 'again' }));
    assert.doesNotThrow(() => c.insert({ id: '1', name: 'str' }));
  });

  it('returns undefined for a missing key', () => {
    const c = newCollection();
    assert.equal(c.get('nope'), undefined);
    assert.equal(c.get(42), undefined);
  });

  it('accepts 0 and safe integer boundaries as keys', () => {
    const c = newCollection();
    c.insert({ id: 0, name: 'zero' });
    c.insert({ id: Number.MAX_SAFE_INTEGER, name: 'max' });
    c.insert({ id: Number.MIN_SAFE_INTEGER, name: 'min' });
    assert.equal(c.get(0)?.name, 'zero');
    assert.equal(c.get(Number.MAX_SAFE_INTEGER)?.name, 'max');
    assert.equal(c.get(Number.MIN_SAFE_INTEGER)?.name, 'min');
  });

  const badKeys: Array<[string, unknown]> = [
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['float', 1.5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['unsafe integer above MAX_SAFE', Number.MAX_SAFE_INTEGER + 1],
    ['unsafe integer 2**53', 2 ** 53],
    ['unsafe integer below MIN_SAFE', Number.MIN_SAFE_INTEGER - 1],
    ['bigint', 1n],
    ['boolean', true],
    ['object', {}],
    ['array', ['a']],
  ];

  for (const [label, key] of badKeys) {
    it(`rejects invalid key: ${label}`, () => {
      const c = newCollection();
      const rec = { id: key, name: 'x' } as unknown as Rec;
      assertPlainThrow(() => c.insert(rec));
      assertPlainThrow(() => c.get(key as never));
    });
  }

  it('get throws on empty string key even when a valid record exists', () => {
    const c = newCollection();
    c.insert({ id: 'valid', name: 'v' });
    assertPlainThrow(() => c.get(''));
    assert.equal(c.get('valid')?.name, 'v');
  });

  it('get throws on float key', () => {
    const c = newCollection();
    c.insert({ id: 1, name: 'one' });
    assertPlainThrow(() => c.get(1.5));
  });

  it('get throws on NaN key', () => {
    const c = newCollection();
    c.insert({ id: 1, name: 'one' });
    assertPlainThrow(() => c.get(Number.NaN));
  });

  it('get throws on unsafe integer key', () => {
    const c = newCollection();
    c.insert({ id: 1, name: 'one' });
    assertPlainThrow(() => c.get(Number.MAX_SAFE_INTEGER + 1));
  });

  it('failed invalid-field insert leaves no partial state', () => {
    const c = newCollection();
    assertPlainThrow(() =>
      c.insert({ id: 'later', name: 'x', n: Number.NaN } as unknown as Rec),
    );
    assert.equal(c.get('later'), undefined);
    assert.doesNotThrow(() => c.insert({ id: 'later', name: 'y' }));
    assert.equal(c.get('later')?.name, 'y');
  });
});

describe('records', () => {
  const badRecords: Array<[string, () => unknown]> = [
    ['missing id', () => ({ name: 'x' })],
    ['undefined id', () => ({ id: undefined, name: 'x' })],
    ['null id', () => ({ id: null, name: 'x' })],
    ['float id', () => ({ id: 2.5 })],
    ['NaN id', () => ({ id: Number.NaN })],
    ['empty string id', () => ({ id: '' })],
    ['undefined field', () => ({ id: 'r', name: undefined })],
    ['nested object field', () => ({ id: 'r', name: { a: 1 } })],
    ['array field', () => ({ id: 'r', name: [1] })],
    ['function field', () => ({ id: 'r', name: () => 1 })],
    ['symbol field', () => ({ id: 'r', name: Symbol('s') })],
    ['NaN field', () => ({ id: 'r', n: Number.NaN })],
    ['Infinity field', () => ({ id: 'r', n: Number.POSITIVE_INFINITY })],
    ['-Infinity field', () => ({ id: 'r', n: Number.NEGATIVE_INFINITY })],
    ['symbol key', () => ({ id: 'r', [Symbol('k')]: 1 })],
    [
      'getter field',
      () => {
        const o: Any = { id: 'r' };
        Object.defineProperty(o, 'name', { enumerable: true, get: () => 'g' });
        return o;
      },
    ],
    [
      'setter-only field',
      () => {
        const o: Any = { id: 'r' };
        Object.defineProperty(o, 'name', { enumerable: true, set: () => {} });
        return o;
      },
    ],
    [
      'non-enumerable field',
      () => {
        const o: Any = { id: 'r' };
        Object.defineProperty(o, 'name', { enumerable: false, value: 'hidden' });
        return o;
      },
    ],
    [
      'class instance',
      () => {
        class Order {
          id = 'r';
          name = 'x';
        }
        return new Order();
      },
    ],
  ];

  for (const [label, make] of badRecords) {
    it(`rejects invalid record: ${label}`, () => {
      const c = newCollection();
      const rec = make() as unknown as Rec;
      assertPlainThrow(() => c.insert(rec));
      // Failed insert must not be visible under any id it carried.
      const id = (rec as Any).id;
      if (id === 'r') {
        assert.equal(c.get(id), undefined);
      } else if (typeof id === 'string' || typeof id === 'number') {
        assertPlainThrow(() => c.get(id));
      }
    });
  }

  it('accepts string, finite number, boolean and null field values', () => {
    const c = newCollection();
    c.insert({ id: 'ok', name: 'a', n: null, b: false } as Rec);
    c.insert({ id: 'ok2', name: '', n: -0.5, b: true } as Rec);
    assert.equal(c.get('ok')?.n, null);
    assert.equal(c.get('ok')?.b, false);
    assert.equal(c.get('ok2')?.n, -0.5);
    assert.equal(c.get('ok2')?.name, '');
  });

  it('failed insert with an invalid field does not reserve the id', () => {
    const c = newCollection();
    assertPlainThrow(() =>
      c.insert({ id: 'r', name: 'x', n: Number.NaN } as unknown as Rec),
    );
    assert.equal(c.get('r'), undefined);
    assert.doesNotThrow(() => c.insert({ id: 'r', name: 'x' }));
    assert.equal(c.get('r')?.name, 'x');
  });
});

describe('visibility', () => {
  it('makes a successful insert visible immediately by key', () => {
    const c = newCollection();
    assert.equal(c.get('a'), undefined);
    c.insert({ id: 'a', name: 'hello', n: 3, b: true });
    assert.deepEqual(c.get('a'), { id: 'a', name: 'hello', n: 3, b: true });
  });

  it('does not expose a failed insert of a duplicate key', () => {
    const c = newCollection();
    c.insert({ id: 'a', name: 'one' });
    assertPlainThrow(() => c.insert({ id: 'a', name: 'two', n: 9 }));
    assert.deepEqual(c.get('a'), { id: 'a', name: 'one' });
  });
});

describe('input copy', () => {
  it('stored value is unaffected by later mutation of the source object', () => {
    const c = newCollection();
    const src: Rec = { id: 's', name: 'before', n: 1 };
    c.insert(src);
    src.name = 'after';
    src.n = 99;
    (src as Any).extra = 'added';
    assert.deepEqual(c.get('s'), { id: 's', name: 'before', n: 1 });
  });

  it('stored value is unaffected by deleting a field from the source', () => {
    const c = newCollection();
    const src: Rec = { id: 's', name: 'keep' };
    c.insert(src);
    delete src.name;
    assert.equal(c.get('s')?.name, 'keep');
  });
});

describe('result copy', () => {
  it('mutating a changed field on a get result does not affect later reads', () => {
    const c = newCollection();
    c.insert({ id: 'r', name: 'orig' });
    const first = c.get('r') as Any;
    first.name = 'hacked';
    assert.equal(c.get('r')?.name, 'orig');
  });

  it('adding a field to a get result does not affect later reads', () => {
    const c = newCollection();
    c.insert({ id: 'r', name: 'orig' });
    const first = c.get('r') as Any;
    first.extra = 1;
    assert.equal('extra' in (c.get('r') as Any), false);
  });

  it('deleting a field from a get result does not affect later reads', () => {
    const c = newCollection();
    c.insert({ id: 'r', name: 'orig' });
    const first = c.get('r') as Any;
    delete first.name;
    assert.deepEqual(c.get('r'), { id: 'r', name: 'orig' });
  });

  it('get results are not the same object across reads', () => {
    const c = newCollection();
    c.insert({ id: 'r', name: 'orig' });
    assert.notEqual(c.get('r'), c.get('r'));
  });
});

describe('key type separation across collections', () => {
  it('number 1 in one collection and "1" in another do not collide', () => {
    const db = createDb();
    const a = newCollection(db, 'a');
    const b = newCollection(db, 'b');
    a.insert({ id: 1, name: 'num' });
    b.insert({ id: '1', name: 'str' });
    assert.equal(a.get('1'), undefined);
    assert.equal(b.get(1), undefined);
    assert.equal(a.get(1)?.name, 'num');
    assert.equal(b.get('1')?.name, 'str');
  });
});

describe('error atomicity', () => {
  it('a rejected insert does not change other records or the collection', () => {
    const c = newCollection();
    c.insert({ id: 'a', name: 'A' });
    assertPlainThrow(() => c.insert({ id: 'b', name: 'B', n: Number.NaN } as unknown as Rec));
    assertPlainThrow(() => c.insert({ id: 'a', name: 'dup' }));
    assert.deepEqual(c.get('a'), { id: 'a', name: 'A' });
    assert.equal(c.get('b'), undefined);
    assert.doesNotThrow(() => c.insert({ id: 'b', name: 'B' }));
  });

  it('collection creation errors leave the existing collection intact', () => {
    const db = createDb();
    const c = newCollection(db);
    c.insert({ id: 'a', name: 'A' });
    assertPlainThrow(() => db.createCollection<Rec>('orders'));
    assert.deepEqual(c.get('a'), { id: 'a', name: 'A' });
  });
});
