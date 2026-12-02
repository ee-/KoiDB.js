var KoidbV1 = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/offline/index.js
  var offline_exports = {};
  __export(offline_exports, {
    OfflineAlreadyExistsError: () => OfflineAlreadyExistsError,
    OfflineBusyError: () => OfflineBusyError,
    OfflineCapabilityError: () => OfflineCapabilityError,
    OfflineConflictError: () => OfflineConflictError,
    OfflineCorruptionError: () => OfflineCorruptionError,
    OfflineError: () => OfflineError,
    OfflineFormatTooNewError: () => OfflineFormatTooNewError,
    OfflineNotFoundError: () => OfflineNotFoundError,
    OfflinePermissionError: () => OfflinePermissionError,
    OfflineQuotaError: () => OfflineQuotaError,
    createOfflineDb: () => createOfflineDb,
    openOfflineDb: () => openOfflineDb,
    probeOfflineSupport: () => probeOfflineSupport,
    restoreBackup: () => restoreBackup
  });

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/internal.js
  function applyPatch(record, patch) {
    return Object.fromEntries([
      ...Object.entries(record),
      ...Object.entries(patch)
    ]);
  }
  function rowsEqual(a, b) {
    if (a === b)
      return true;
    if (a === void 0 || b === void 0)
      return false;
    const entries = Object.entries(a);
    if (entries.length !== Object.entries(b).length)
      return false;
    for (const [field, value] of entries) {
      if (!Object.prototype.hasOwnProperty.call(b, field) || b[field] !== value) {
        return false;
      }
    }
    return true;
  }

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/thenable.js
  function isThenable(value) {
    if (typeof value !== "function" && (typeof value !== "object" || value === null)) {
      return false;
    }
    try {
      return "then" in value && typeof value.then === "function";
    } catch {
      return true;
    }
  }
  function consumeThenable(value, onRejected) {
    const reject = (reason) => {
      try {
        onRejected(reason);
      } catch {
      }
    };
    try {
      if (value instanceof Promise) {
        Promise.prototype.then.call(value, void 0, reject);
        return;
      }
    } catch {
    }
    try {
      Promise.prototype.then.call(Promise.resolve(value), void 0, reject);
    } catch {
    }
  }

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/validate.js
  var hasOwn = Object.prototype.hasOwnProperty;
  function isValidKey(value) {
    return typeof value === "string" && value.length > 0 || typeof value === "number" && Number.isSafeInteger(value);
  }
  function validateKey(value, label = "Key") {
    if (!isValidKey(value)) {
      throw new Error(`${label} must be a non-empty string or a safe integer number`);
    }
  }
  function duplicateKeyError(collection, id) {
    const label = typeof id === "string" ? JSON.stringify(id) : String(id);
    return new Error(`Collection "${collection}" already has a record with key ${label}`);
  }
  function isPlainRecord(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }
  function isScalar(value) {
    return value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value);
  }
  function snapshotFlatProperties(record, label) {
    if (!isPlainRecord(record)) {
      throw new Error(`${label} must be a plain object with string keys`);
    }
    const snapshot = /* @__PURE__ */ Object.create(null);
    for (const name of Reflect.ownKeys(record)) {
      if (typeof name === "symbol") {
        throw new Error(`${label} must not contain symbol keys`);
      }
      if (label === "Patch" && name === "id") {
        throw new Error('Patch must not include an "id" property');
      }
      const descriptor = Object.getOwnPropertyDescriptor(record, name);
      if (!descriptor?.enumerable) {
        throw new Error(`${label} property "${name}" must be enumerable`);
      }
      if (!hasOwn.call(descriptor, "value")) {
        throw new Error(`${label} property "${name}" must not be an accessor`);
      }
      if (!isScalar(descriptor.value)) {
        throw new Error(`${label} property "${name}" must be a string, finite number, boolean, or null`);
      }
      snapshot[name] = descriptor.value;
    }
    return snapshot;
  }
  function snapshotRecord(record) {
    const snapshot = snapshotFlatProperties(record, "Record");
    if (!hasOwn.call(snapshot, "id")) {
      throw new Error('Record must have an "id" property');
    }
    validateKey(snapshot.id, 'Record "id"');
    return snapshot;
  }
  function snapshotPatch(patch) {
    return snapshotFlatProperties(patch, "Patch");
  }
  function snapshotConditions(conditions) {
    return snapshotFlatProperties(conditions, "Conditions");
  }
  function snapshotBounds(bounds) {
    const snapshot = snapshotFlatProperties(bounds, "Bounds");
    let count = 0;
    for (const name of Object.keys(snapshot)) {
      if (name !== "gt" && name !== "gte" && name !== "lt" && name !== "lte") {
        throw new Error(`Bounds property "${name}" is not one of "gt", "gte", "lt", or "lte"`);
      }
      count += 1;
    }
    if (count === 0) {
      throw new Error("Bounds must include at least one of gt, gte, lt, or lte");
    }
    if (hasOwn.call(snapshot, "gt") && hasOwn.call(snapshot, "gte")) {
      throw new Error('Bounds must not include both "gt" and "gte"');
    }
    if (hasOwn.call(snapshot, "lt") && hasOwn.call(snapshot, "lte")) {
      throw new Error('Bounds must not include both "lt" and "lte"');
    }
    return snapshot;
  }
  function copyRecord(record) {
    return Object.fromEntries(Object.entries(record));
  }

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/subscription.js
  function copyRows(rows) {
    return rows.map(copyRecord);
  }
  function rowsArrayEqual(a, b) {
    if (a.length !== b.length)
      return false;
    for (let index = 0; index < a.length; index += 1) {
      if (!rowsEqual(a[index], b[index]))
        return false;
    }
    return true;
  }
  function reportError(subscription, error) {
    const onError = subscription.onError;
    if (onError === void 0)
      return;
    try {
      const returned = onError(error);
      if (isThenable(returned)) {
        consumeThenable(returned, () => {
        });
      }
    } catch {
    }
  }
  var SubscriptionStore = class {
    #subscriptions = /* @__PURE__ */ new Set();
    #queue = [];
    #delivering = false;
    subscribe(evaluate, listener, onError) {
      if (typeof listener !== "function") {
        throw new Error("Subscription listener must be a function");
      }
      if (onError !== void 0 && typeof onError !== "function") {
        throw new Error("Subscription onError must be a function");
      }
      const initial = evaluate();
      const subscription = {
        active: true,
        evaluate,
        listener,
        onError,
        lastResult: initial
      };
      this.#subscriptions.add(subscription);
      const outerDelivery = this.#delivering;
      if (!outerDelivery)
        this.#delivering = true;
      try {
        this.#deliver(subscription, copyRows(initial));
      } finally {
        if (!outerDelivery) {
          try {
            this.#drain();
          } finally {
            this.#delivering = false;
          }
        }
      }
      let closed = false;
      return () => {
        if (closed)
          return;
        closed = true;
        this.#detach(subscription);
      };
    }
    #detach(subscription) {
      subscription.active = false;
      this.#subscriptions.delete(subscription);
      subscription.evaluate = void 0;
      subscription.listener = void 0;
      subscription.onError = void 0;
      subscription.lastResult = void 0;
    }
    /**
     * Invalidates every subscription and discards queued notifications.
     * Offline close uses this before waiting for an in-flight commit.
     */
    close() {
      for (const subscription of [...this.#subscriptions]) {
        this.#detach(subscription);
      }
      this.#queue.length = 0;
    }
    /** Called once for each data-changing commit, after its state is published. */
    publish() {
      const notifications = [];
      for (const subscription of this.#subscriptions) {
        if (!subscription.active)
          continue;
        const evaluate = subscription.evaluate;
        if (evaluate === void 0)
          continue;
        let result;
        try {
          result = evaluate();
        } catch (error) {
          reportError(subscription, error);
          continue;
        }
        if (subscription.lastResult !== void 0 && rowsArrayEqual(result, subscription.lastResult)) {
          continue;
        }
        subscription.lastResult = result;
        notifications.push({
          subscription,
          rows: copyRows(result)
        });
      }
      if (notifications.length === 0)
        return;
      this.#queue.push(notifications);
      if (this.#delivering)
        return;
      this.#delivering = true;
      try {
        this.#drain();
      } finally {
        this.#delivering = false;
      }
    }
    #drain() {
      while (this.#queue.length > 0) {
        const notifications = this.#queue.shift();
        for (const notification of notifications) {
          const subscription = notification.subscription;
          if (!subscription.active)
            continue;
          this.#deliver(subscription, notification.rows);
        }
      }
    }
    #deliver(subscription, rows) {
      const listener = subscription.listener;
      if (listener === void 0)
        return;
      try {
        const returned = listener(rows);
        if (isThenable(returned)) {
          consumeThenable(returned, (reason) => reportError(subscription, reason));
        }
      } catch (error) {
        reportError(subscription, error);
      }
    }
  };

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/offline/errors.js
  var OfflineError = class extends Error {
    code;
    constructor(code, message, options) {
      super(message, options);
      this.name = "OfflineError";
      this.code = code;
    }
  };
  var OfflineCapabilityError = class extends OfflineError {
    code = "capability";
    constructor(message = "Offline storage is not supported in this context", options) {
      super("capability", message, options);
      this.name = "OfflineCapabilityError";
    }
  };
  var OfflinePermissionError = class extends OfflineError {
    code = "permission";
    constructor(message = "Persistent storage permission was not granted", options) {
      super("permission", message, options);
      this.name = "OfflinePermissionError";
    }
  };
  var OfflineBusyError = class extends OfflineError {
    code = "busy";
    constructor(message = "Database is already open in another context", options) {
      super("busy", message, options);
      this.name = "OfflineBusyError";
    }
  };
  var OfflineNotFoundError = class extends OfflineError {
    code = "not_found";
    constructor(message = "Database does not exist", options) {
      super("not_found", message, options);
      this.name = "OfflineNotFoundError";
    }
  };
  var OfflineAlreadyExistsError = class extends OfflineError {
    code = "already_exists";
    constructor(message = "Database already exists", options) {
      super("already_exists", message, options);
      this.name = "OfflineAlreadyExistsError";
    }
  };
  var OfflineFormatTooNewError = class extends OfflineError {
    code = "format_too_new";
    constructor(message = "Database format is newer than this client supports", options) {
      super("format_too_new", message, options);
      this.name = "OfflineFormatTooNewError";
    }
  };
  var OfflineCorruptionError = class extends OfflineError {
    code = "corruption";
    constructor(message = "Database data is corrupt", options) {
      super("corruption", message, options);
      this.name = "OfflineCorruptionError";
    }
  };
  var OfflineQuotaError = class extends OfflineError {
    code = "quota";
    constructor(message = "Storage quota was exceeded", options) {
      super("quota", message, options);
      this.name = "OfflineQuotaError";
    }
  };
  var OfflineConflictError = class extends OfflineError {
    code = "conflict";
    constructor(message = "Commit conflicts with the current database state", options) {
      super("conflict", message, options);
      this.name = "OfflineConflictError";
    }
  };
  function errorName(error) {
    if (typeof error !== "object" || error === null || !("name" in error))
      return "";
    const name = error.name;
    return typeof name === "string" ? name : "";
  }
  function toOfflineError(error) {
    if (error instanceof OfflineError)
      return error;
    const name = errorName(error);
    if (name === "QuotaExceededError") {
      return new OfflineQuotaError("Storage quota was exceeded", { cause: error });
    }
    if (name === "VersionError") {
      return new OfflineFormatTooNewError("Database was created by a newer client", { cause: error });
    }
    if (name === "SecurityError" || name === "NotAllowedError") {
      return new OfflinePermissionError("The browser denied access to offline storage", {
        cause: error
      });
    }
    if (name === "NotSupportedError") {
      return new OfflineCapabilityError("The browser does not support this storage operation", {
        cause: error
      });
    }
    return new OfflineCorruptionError("Offline storage operation failed", { cause: error });
  }

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/offline/store.js
  var FORMAT_VERSION = 1;
  var META_STORE = "meta";
  var RECORD_STORE = "records";
  var META_KEY = "database";
  function databaseName(name) {
    return `koidb:${name}`;
  }
  function randomId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    throw new OfflineCapabilityError("crypto.randomUUID is required to create a database");
  }
  function createMeta(name, collections) {
    const sequences = Object.fromEntries(collections.map((collection) => [collection, 0]));
    return {
      formatVersion: FORMAT_VERSION,
      dbId: randomId(),
      name,
      collections: [...collections],
      sequences,
      version: 0,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  function parseMeta(value, expectedName) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new OfflineCorruptionError("Database metadata is not an object");
    }
    const meta = new Map(Object.entries(value));
    const formatVersion = meta.get("formatVersion");
    if (typeof formatVersion !== "number" || !Number.isSafeInteger(formatVersion) || formatVersion < 1) {
      throw new OfflineCorruptionError("Database format version is invalid");
    }
    if (formatVersion > FORMAT_VERSION) {
      throw new OfflineFormatTooNewError(`Database format version ${formatVersion} is newer than supported version ${FORMAT_VERSION}`);
    }
    if (formatVersion !== FORMAT_VERSION) {
      throw new OfflineCorruptionError("Database format version is not supported");
    }
    const dbId = meta.get("dbId");
    if (typeof dbId !== "string" || dbId.length === 0) {
      throw new OfflineCorruptionError("Database id is missing");
    }
    if (meta.get("name") !== expectedName) {
      throw new OfflineCorruptionError("Database metadata name does not match");
    }
    const collections = meta.get("collections");
    if (!Array.isArray(collections)) {
      throw new OfflineCorruptionError("Database collections are missing");
    }
    const seenCollections = /* @__PURE__ */ new Set();
    for (const collection of collections) {
      if (typeof collection !== "string" || collection.length === 0 || seenCollections.has(collection)) {
        throw new OfflineCorruptionError("Database collections are invalid");
      }
      seenCollections.add(collection);
    }
    const sequenceValue = meta.get("sequences");
    if (typeof sequenceValue !== "object" || sequenceValue === null || Array.isArray(sequenceValue)) {
      throw new OfflineCorruptionError("Database sequence counters are missing");
    }
    const sequencePrototype = Object.getPrototypeOf(sequenceValue);
    if (sequencePrototype !== Object.prototype && sequencePrototype !== null) {
      throw new OfflineCorruptionError("Database sequence counters are not a plain object");
    }
    const sequenceMap = new Map(Object.entries(sequenceValue));
    if (sequenceMap.size !== seenCollections.size) {
      throw new OfflineCorruptionError("Database sequence counters do not match collections");
    }
    const sequences = Object.fromEntries([...seenCollections].map((collection) => {
      const sequence = sequenceMap.get(collection);
      if (typeof sequence !== "number" || !Number.isSafeInteger(sequence) || sequence < 0) {
        throw new OfflineCorruptionError("Database sequence counter is invalid");
      }
      return [collection, sequence];
    }));
    const version = meta.get("version");
    if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
      throw new OfflineCorruptionError("Database committed version is invalid");
    }
    const createdAt = meta.get("createdAt");
    if (typeof createdAt !== "string" || createdAt.length === 0) {
      throw new OfflineCorruptionError("Database creation time is missing");
    }
    return {
      formatVersion,
      dbId,
      name: expectedName,
      collections: [...collections],
      sequences,
      version,
      createdAt
    };
  }
  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(toOfflineError(request.error));
    });
  }
  function transactionDone(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(toOfflineError(transaction.error));
      transaction.onabort = () => reject(toOfflineError(transaction.error));
    });
  }
  function openNewDb(name) {
    return new Promise((resolve, reject) => {
      let upgraded = false;
      let blocked = false;
      let settled = false;
      const request = indexedDB.open(name, FORMAT_VERSION);
      request.onupgradeneeded = () => {
        upgraded = true;
        const db = request.result;
        db.createObjectStore(META_STORE);
        db.createObjectStore(RECORD_STORE);
      };
      request.onblocked = () => {
        blocked = true;
        if (!settled) {
          settled = true;
          reject(new OfflineBusyError(`Database "${name}" is blocked by another connection`));
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked || !upgraded) {
          db.close();
          if (!settled) {
            settled = true;
            reject(new OfflineCorruptionError(`Database "${name}" already exists without KoiDB metadata`));
          }
          return;
        }
        if (!settled) {
          settled = true;
          resolve(db);
        }
      };
      request.onerror = () => {
        if (!settled) {
          settled = true;
          reject(toOfflineError(request.transaction?.error ?? request.error));
        }
      };
    });
  }
  function openExistingDb(name) {
    return new Promise((resolve, reject) => {
      let missing = false;
      let settled = false;
      const request = indexedDB.open(name);
      request.onupgradeneeded = () => {
        missing = true;
        request.transaction?.abort();
      };
      request.onsuccess = () => {
        if (missing) {
          request.result.close();
          if (!settled) {
            settled = true;
            resolve(null);
          }
          return;
        }
        if (!settled) {
          settled = true;
          resolve(request.result);
        }
      };
      request.onerror = (event) => {
        if (missing) {
          event.preventDefault();
          if (!settled) {
            settled = true;
            resolve(null);
          }
          return;
        }
        if (!settled) {
          settled = true;
          reject(toOfflineError(request.error));
        }
      };
    });
  }
  async function databaseExists(name) {
    const factory = indexedDB;
    if (typeof factory.databases === "function") {
      try {
        const databases = await factory.databases();
        return databases.some((database) => database.name === name);
      } catch {
      }
    }
    const db = await openExistingDb(name);
    if (db === null)
      return false;
    db.close();
    return true;
  }
  async function readMeta(db) {
    if (!db.objectStoreNames.contains(META_STORE))
      return void 0;
    const transaction = db.transaction(META_STORE, "readonly");
    const done = transactionDone(transaction);
    try {
      const value = await requestResult(transaction.objectStore(META_STORE).get(META_KEY));
      await done;
      return value;
    } catch (error) {
      done.catch(() => {
      });
      throw error;
    }
  }
  async function writeMeta(db, meta) {
    const transaction = db.transaction(META_STORE, "readwrite", {
      durability: "strict"
    });
    const done = transactionDone(transaction);
    try {
      transaction.objectStore(META_STORE).put(meta, META_KEY);
      await done;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
      }
      done.catch(() => {
      });
      throw error;
    }
  }
  function deleteDatabase(name) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const request = indexedDB.deleteDatabase(name);
      request.onblocked = () => {
        if (!settled) {
          settled = true;
          reject(new OfflineBusyError(`Database "${name}" deletion is blocked`));
        }
      };
      request.onerror = () => {
        if (!settled) {
          settled = true;
          reject(toOfflineError(request.error));
        }
      };
      request.onsuccess = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
    });
  }
  function parseCommittedRecords(keys, values, collections, sequences) {
    if (keys.length !== values.length) {
      throw new OfflineCorruptionError("Database record keys and values do not match");
    }
    const allowedCollections = /* @__PURE__ */ new Set();
    for (const collection of collections) {
      if (typeof collection !== "string" || collection.length === 0) {
        throw new OfflineCorruptionError("Database collection list is invalid");
      }
      if (allowedCollections.has(collection)) {
        throw new OfflineCorruptionError("Database collection list is invalid");
      }
      allowedCollections.add(collection);
    }
    const nextSequences = /* @__PURE__ */ new Map();
    for (const collection of allowedCollections) {
      const next = sequences[collection];
      if (typeof next !== "number" || !Number.isSafeInteger(next) || next < 0) {
        throw new OfflineCorruptionError("Database sequence counter is invalid");
      }
      nextSequences.set(collection, next);
    }
    const seenIds = /* @__PURE__ */ new Map();
    const seenSequences = /* @__PURE__ */ new Map();
    const records = [];
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      if (!Array.isArray(key) || key.length !== 3) {
        throw new OfflineCorruptionError("Database record key is not a [collection, sequence, id] triplet");
      }
      const collection = key[0];
      const sequence = key[1];
      const id = key[2];
      if (typeof collection !== "string" || !allowedCollections.has(collection) || typeof sequence !== "number" || !Number.isSafeInteger(sequence) || sequence < 0 || !isValidKey(id)) {
        throw new OfflineCorruptionError("Database record key is not a [collection, sequence, id] triplet");
      }
      const next = nextSequences.get(collection);
      if (next === void 0 || sequence >= next) {
        throw new OfflineCorruptionError("Database record sequence is outside its collection counter");
      }
      let row;
      try {
        row = snapshotRecord(values[index]);
      } catch (error) {
        throw new OfflineCorruptionError("Database record value is invalid", {
          cause: error
        });
      }
      if (row.id !== id) {
        throw new OfflineCorruptionError("Database record id does not match its key");
      }
      const collectionIds = seenIds.get(collection) ?? /* @__PURE__ */ new Set();
      if (collectionIds.has(id)) {
        throw new OfflineCorruptionError("Database record id is duplicated");
      }
      collectionIds.add(id);
      seenIds.set(collection, collectionIds);
      const collectionSequences = seenSequences.get(collection) ?? /* @__PURE__ */ new Set();
      if (collectionSequences.has(sequence)) {
        throw new OfflineCorruptionError("Database record sequence is duplicated");
      }
      collectionSequences.add(sequence);
      seenSequences.set(collection, collectionSequences);
      records.push({ collection, sequence, id, value: row });
    }
    const order = /* @__PURE__ */ new Map();
    collections.forEach((collection, index) => {
      order.set(collection, index);
    });
    records.sort((left, right) => {
      const leftOrder = order.get(left.collection) ?? 0;
      const rightOrder = order.get(right.collection) ?? 0;
      if (leftOrder !== rightOrder)
        return leftOrder - rightOrder;
      return left.sequence - right.sequence;
    });
    return records;
  }
  async function readCommittedRecords(db, collections, sequences) {
    if (!db.objectStoreNames.contains(RECORD_STORE)) {
      throw new OfflineCorruptionError("Database record store is missing");
    }
    const transaction = db.transaction(RECORD_STORE, "readonly");
    const done = transactionDone(transaction);
    const store = transaction.objectStore(RECORD_STORE);
    try {
      const [keys, values] = await Promise.all([
        requestResult(store.getAllKeys()),
        requestResult(store.getAll())
      ]);
      await done;
      return parseCommittedRecords(keys, values, collections, sequences);
    } catch (error) {
      done.catch(() => {
      });
      throw error;
    }
  }
  async function probeStrictDurability() {
    try {
      await ensureStrictDurability();
      return true;
    } catch {
      return false;
    }
  }
  async function ensureStrictDurability() {
    const name = `koidb:probe:${randomProbeId()}`;
    let db;
    try {
      db = await new Promise((resolve, reject) => {
        let blocked = false;
        let settled = false;
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore("probe");
        };
        request.onblocked = () => {
          blocked = true;
          if (!settled) {
            settled = true;
            reject(new OfflineBusyError("Durability probe is blocked"));
          }
        };
        request.onerror = () => {
          if (!settled) {
            settled = true;
            reject(request.error);
          }
        };
        request.onsuccess = () => {
          if (blocked) {
            request.result.close();
            return;
          }
          if (!settled) {
            settled = true;
            resolve(request.result);
          }
        };
      });
      const invalidOptions = {
        durability: "koidb-invalid"
      };
      let ignored = false;
      try {
        const invalid = db.transaction(["probe"], "readwrite", invalidOptions);
        ignored = true;
        try {
          invalid.abort();
        } catch {
        }
      } catch (error) {
        if (!(error instanceof TypeError)) {
          throw toOfflineError(error);
        }
      }
      if (ignored) {
        throw new OfflineCapabilityError("This browser ignores unknown IndexedDB durability options");
      }
      const transaction = db.transaction(["probe"], "readwrite", {
        durability: "strict"
      });
      const done = transactionDone(transaction);
      try {
        transaction.objectStore("probe").put(1, "probe");
        await done;
      } catch (error) {
        done.catch(() => {
        });
        throw error;
      }
    } catch (error) {
      throw toOfflineError(error);
    } finally {
      db?.close();
      indexedDB.deleteDatabase(name);
    }
  }
  function randomProbeId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
  function acquireLock(name) {
    const lockName = `koidb:lock:${name}`;
    return new Promise((resolve, reject) => {
      let releaseHold;
      const hold = new Promise((resolveHold) => {
        releaseHold = resolveHold;
      });
      let settled = false;
      let request;
      const fail = (error) => {
        if (settled)
          return;
        settled = true;
        reject(toOfflineError(error));
      };
      try {
        request = navigator.locks.request(lockName, { mode: "exclusive", ifAvailable: true }, async (lock) => {
          if (lock === null) {
            if (!settled) {
              settled = true;
              reject(new OfflineBusyError(`Database "${name}" is already open in another context`));
            }
            return;
          }
          if (!settled) {
            settled = true;
            resolve({
              release: async () => {
                releaseHold?.();
                await request;
              }
            });
          }
          await hold;
        });
      } catch (error) {
        fail(error);
        return;
      }
      request.catch(fail);
    });
  }
  function requireLockSupport() {
    if (typeof navigator === "undefined" || navigator.locks === void 0 || navigator.locks === null || typeof navigator.locks.request !== "function") {
      throw new OfflineCapabilityError("Web Locks are not available");
    }
  }
  function requirePersistenceApi() {
    if (typeof navigator === "undefined" || navigator.storage === void 0 || typeof navigator.storage.persist !== "function" || typeof navigator.storage.persisted !== "function") {
      throw new OfflineCapabilityError("The Storage API persist() and persisted() are not available");
    }
  }
  async function requestPersistence() {
    let granted;
    try {
      granted = await navigator.storage.persist();
    } catch (error) {
      throw toOfflineError(error);
    }
    if (!granted) {
      throw new OfflinePermissionError("Persistent storage was not granted");
    }
    let persisted;
    try {
      persisted = await navigator.storage.persisted();
    } catch (error) {
      throw toOfflineError(error);
    }
    if (!persisted) {
      throw new OfflinePermissionError("Persistent storage was not granted");
    }
  }

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/offline/backup.js
  var BACKUP_FORMAT = "koidb-backup";
  var BACKUP_FORMAT_VERSION = 1;
  var BACKUP_CHECKSUM_ALGORITHM = "SHA-256";
  var TOP_LEVEL_KEYS = [
    "format",
    "formatVersion",
    "exportedAt",
    "database",
    "records",
    "checksum"
  ];
  var DATABASE_KEYS = [
    "dbId",
    "name",
    "collections",
    "sequences",
    "version",
    "createdAt"
  ];
  var RECORD_KEYS = ["collection", "sequence", "id", "value"];
  var CHECKSUM_KEYS = ["algorithm", "value"];
  var CHECKSUM_PATTERN = /^[0-9a-f]{64}$/;
  var ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  function isIsoTimestamp(value) {
    if (typeof value !== "string" || !ISO_TIMESTAMP_PATTERN.test(value)) {
      return false;
    }
    const time = Date.parse(value);
    return !Number.isNaN(time) && new Date(time).toISOString() === value;
  }
  function assertVersionConsistency(meta, records) {
    const hasSequences = meta.collections.some((collection) => meta.sequences[collection] > 0);
    if (meta.version === 0 && (records.length > 0 || hasSequences)) {
      throw corruption("Backup version is inconsistent with its records and sequence counters");
    }
    if (meta.version > 0 && records.length === 0 && !hasSequences) {
      throw corruption("Backup version is inconsistent with its records and sequence counters");
    }
  }
  function corruption(message, cause) {
    return cause === void 0 ? new OfflineCorruptionError(message) : new OfflineCorruptionError(message, { cause });
  }
  function plainObject(value, label) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw corruption(`${label} must be an object`);
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw corruption(`${label} must be a plain object`);
    }
    return value;
  }
  function assertExactKeys(value, expected, label) {
    const keys = Reflect.ownKeys(value);
    if (keys.length !== expected.length) {
      throw corruption(`${label} has unexpected fields`);
    }
    for (const key of keys) {
      if (typeof key !== "string" || !expected.includes(key)) {
        throw corruption(`${label} has unexpected fields`);
      }
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor?.enumerable || !("value" in descriptor)) {
        throw corruption(`${label} has an invalid field`);
      }
    }
  }
  function canonicalJson(value) {
    if (value === null)
      return "null";
    if (typeof value === "string")
      return JSON.stringify(value);
    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        throw corruption("Backup contains a non-finite number");
      }
      return JSON.stringify(value);
    }
    if (typeof value === "boolean")
      return value ? "true" : "false";
    if (Array.isArray(value)) {
      return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
    }
    if (typeof value === "object") {
      const record = value;
      const keys = Object.keys(record).sort();
      return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
    }
    throw corruption("Backup contains a value that is not JSON");
  }
  async function sha256Hex(text) {
    const cryptoValue = globalThis.crypto;
    const subtle = cryptoValue?.subtle;
    if (subtle === void 0 || typeof subtle.digest !== "function") {
      throw new OfflineCapabilityError("SHA-256 backup checksums require Web Crypto (crypto.subtle)");
    }
    let digest;
    try {
      digest = await subtle.digest("SHA-256", new TextEncoder().encode(text));
    } catch (error) {
      throw new OfflineCapabilityError("The browser could not compute the SHA-256 backup checksum", { cause: error });
    }
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  function databaseContent(meta) {
    return {
      dbId: meta.dbId,
      name: meta.name,
      collections: [...meta.collections],
      sequences: Object.fromEntries(meta.collections.map((collection) => [collection, meta.sequences[collection]])),
      version: meta.version,
      createdAt: meta.createdAt
    };
  }
  function recordContent(record) {
    return {
      collection: record.collection,
      sequence: record.sequence,
      id: record.id,
      value: Object.fromEntries(Object.entries(record.value))
    };
  }
  function backupContent(meta, records, exportedAt) {
    return {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt,
      database: databaseContent(meta),
      records: records.map(recordContent)
    };
  }
  function snapshotFingerprint(meta, records) {
    return canonicalJson({
      database: databaseContent(meta),
      records: records.map(recordContent)
    });
  }
  async function createBackup(meta, records) {
    assertVersionConsistency(meta, records);
    const exportedAt = (/* @__PURE__ */ new Date()).toISOString();
    const value = await sha256Hex(canonicalJson(backupContent(meta, records, exportedAt)));
    return {
      ...backupContent(meta, records, exportedAt),
      checksum: { algorithm: BACKUP_CHECKSUM_ALGORITHM, value }
    };
  }
  async function readDatabaseSnapshot(db, expectedName) {
    if (!db.objectStoreNames.contains(META_STORE)) {
      throw corruption("Database metadata store is missing");
    }
    if (!db.objectStoreNames.contains(RECORD_STORE)) {
      throw corruption("Database record store is missing");
    }
    const transaction = db.transaction([META_STORE, RECORD_STORE], "readonly");
    const done = transactionDone(transaction);
    try {
      const recordStore = transaction.objectStore(RECORD_STORE);
      const [rawMeta, keys, values] = await Promise.all([
        requestResult(transaction.objectStore(META_STORE).get(META_KEY)),
        requestResult(recordStore.getAllKeys()),
        requestResult(recordStore.getAll())
      ]);
      await done;
      if (rawMeta === void 0) {
        throw corruption("Database metadata is missing");
      }
      const meta = parseMeta(rawMeta, expectedName);
      const records = parseCommittedRecords(keys, values, meta.collections, meta.sequences);
      return { meta, records };
    } catch (error) {
      done.catch(() => {
      });
      throw error;
    }
  }
  function parseBackupJson(value) {
    try {
      return JSON.parse(value);
    } catch (error) {
      throw corruption("Backup JSON is truncated or invalid", error);
    }
  }
  async function validateBackup(input) {
    const raw = typeof input === "string" ? parseBackupJson(input) : input;
    const top = plainObject(raw, "Backup");
    assertExactKeys(top, TOP_LEVEL_KEYS, "Backup");
    if (top.format !== BACKUP_FORMAT) {
      throw corruption("Backup format is not supported");
    }
    const formatVersion = top.formatVersion;
    if (typeof formatVersion !== "number" || !Number.isSafeInteger(formatVersion) || formatVersion < 1) {
      throw corruption("Backup format version is invalid");
    }
    if (formatVersion > BACKUP_FORMAT_VERSION) {
      throw new OfflineFormatTooNewError(`Backup format version ${formatVersion} is newer than supported version ${BACKUP_FORMAT_VERSION}`);
    }
    if (formatVersion !== BACKUP_FORMAT_VERSION) {
      throw corruption("Backup format version is not supported");
    }
    const exportedAt = top.exportedAt;
    if (!isIsoTimestamp(exportedAt)) {
      throw corruption("Backup export timestamp is not a valid ISO-8601 timestamp");
    }
    const databaseValue = plainObject(top.database, "Backup database");
    assertExactKeys(databaseValue, DATABASE_KEYS, "Backup database");
    if (typeof databaseValue.name !== "string" || databaseValue.name.length === 0) {
      throw corruption("Backup database name is missing");
    }
    if (!isIsoTimestamp(databaseValue.createdAt)) {
      throw corruption("Backup creation time is not a valid ISO-8601 timestamp");
    }
    const meta = parseMeta({
      formatVersion,
      dbId: databaseValue.dbId,
      name: databaseValue.name,
      collections: databaseValue.collections,
      sequences: databaseValue.sequences,
      version: databaseValue.version,
      createdAt: databaseValue.createdAt
    }, databaseValue.name);
    const recordValues = top.records;
    if (!Array.isArray(recordValues)) {
      throw corruption("Backup records are missing");
    }
    const collectionOrder = /* @__PURE__ */ new Map();
    meta.collections.forEach((collection, index) => {
      collectionOrder.set(collection, index);
    });
    const keys = [];
    const values = [];
    let group = -1;
    let previousSequence = -1;
    for (const entry of recordValues) {
      const record = plainObject(entry, "Backup record");
      assertExactKeys(record, RECORD_KEYS, "Backup record");
      const collection = record.collection;
      if (typeof collection !== "string" || !collectionOrder.has(collection)) {
        throw corruption("Backup record collection is not listed in the database");
      }
      const sequence = record.sequence;
      if (typeof sequence !== "number" || !Number.isSafeInteger(sequence) || sequence < 0) {
        throw corruption("Backup record sequence is invalid");
      }
      const id = record.id;
      if (!isValidKey(id)) {
        throw corruption("Backup record id is invalid");
      }
      const nextGroup = collectionOrder.get(collection);
      if (nextGroup < group) {
        throw corruption("Backup records are not grouped in collection order");
      }
      if (nextGroup > group) {
        group = nextGroup;
        previousSequence = -1;
      }
      if (sequence <= previousSequence) {
        throw corruption("Backup records are not in sequence order");
      }
      previousSequence = sequence;
      keys.push([collection, sequence, id]);
      values.push(record.value);
    }
    const records = parseCommittedRecords(keys, values, meta.collections, meta.sequences);
    assertVersionConsistency(meta, records);
    const checksum = plainObject(top.checksum, "Backup checksum");
    assertExactKeys(checksum, CHECKSUM_KEYS, "Backup checksum");
    if (checksum.algorithm !== BACKUP_CHECKSUM_ALGORITHM) {
      throw corruption("Backup checksum algorithm is not supported");
    }
    const checksumValue = checksum.value;
    if (typeof checksumValue !== "string" || !CHECKSUM_PATTERN.test(checksumValue)) {
      throw corruption("Backup checksum value is invalid");
    }
    const content = backupContent(meta, records, exportedAt);
    const actual = await sha256Hex(canonicalJson(content));
    if (actual !== checksumValue.toLowerCase()) {
      throw corruption("Backup checksum does not match its content");
    }
    return { meta, records, exportedAt };
  }
  async function writeDatabaseSnapshot(db, meta, records) {
    const transaction = db.transaction([RECORD_STORE, META_STORE], "readwrite", { durability: "strict" });
    const done = transactionDone(transaction);
    try {
      const recordStore = transaction.objectStore(RECORD_STORE);
      const metaStore = transaction.objectStore(META_STORE);
      metaStore.put(meta, META_KEY);
      for (const record of records) {
        recordStore.put(record.value, [
          record.collection,
          record.sequence,
          record.id
        ]);
      }
      await done;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
      }
      done.catch(() => {
      });
      throw toOfflineError(error);
    }
  }

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/order.js
  var hasOwn2 = Object.prototype.hasOwnProperty;
  function compareKeys(a, b) {
    if (typeof a === "number" && typeof b === "number") {
      if (a < b)
        return -1;
      if (a > b)
        return 1;
      return 0;
    }
    if (typeof a === "number")
      return -1;
    if (typeof b === "number")
      return 1;
    if (a < b)
      return -1;
    if (a > b)
      return 1;
    return 0;
  }
  function scalarRank(value) {
    if (value === null)
      return 1;
    if (typeof value === "boolean")
      return 2;
    if (typeof value === "number")
      return 3;
    return 4;
  }
  function valueRank(record, field) {
    if (!hasOwn2.call(record, field))
      return 0;
    return scalarRank(record[field]);
  }
  function compareScalars(a, b) {
    const rankA = scalarRank(a);
    const rankB = scalarRank(b);
    if (rankA !== rankB)
      return rankA - rankB;
    if (rankA === 1)
      return 0;
    if (rankA === 2) {
      if (a === b)
        return 0;
      return a === false ? -1 : 1;
    }
    if (rankA === 3) {
      const numberA = a;
      const numberB = b;
      if (numberA < numberB)
        return -1;
      if (numberA > numberB)
        return 1;
      return 0;
    }
    const stringA = a;
    const stringB = b;
    if (stringA < stringB)
      return -1;
    if (stringA > stringB)
      return 1;
    return 0;
  }
  function compareField(a, b, field) {
    const rankA = valueRank(a, field);
    const rankB = valueRank(b, field);
    if (rankA !== rankB)
      return rankA - rankB;
    if (rankA < 2)
      return 0;
    return compareScalars(a[field], b[field]);
  }
  function hasField(record, field) {
    return hasOwn2.call(record, field);
  }

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/range-index.js
  var rangeIndexStats = {
    builds: 0,
    indexedQueries: 0,
    fullScanQueries: 0
  };
  var rangeIndexEnabled = true;
  function isRangeIndexEnabled() {
    return rangeIndexEnabled;
  }
  function snapshotRange(field, bounds) {
    const snapshot = snapshotBounds(bounds);
    const predicate = { field };
    if (hasField(snapshot, "gte")) {
      predicate.lower = { value: snapshot.gte, inclusive: true };
    } else if (hasField(snapshot, "gt")) {
      predicate.lower = { value: snapshot.gt, inclusive: false };
    }
    if (hasField(snapshot, "lte")) {
      predicate.upper = { value: snapshot.lte, inclusive: true };
    } else if (hasField(snapshot, "lt")) {
      predicate.upper = { value: snapshot.lt, inclusive: false };
    }
    return predicate;
  }

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/query.js
  function matches(row, conditions, ranges) {
    for (const [field, value] of conditions) {
      if (!hasField(row, field) || row[field] !== value) {
        return false;
      }
    }
    for (const range of ranges) {
      if (!hasField(row, range.field))
        return false;
      const value = row[range.field];
      const lower = range.lower;
      if (lower !== void 0) {
        const order = compareScalars(value, lower.value);
        if (order < 0 || order === 0 && !lower.inclusive)
          return false;
      }
      const upper = range.upper;
      if (upper !== void 0) {
        const order = compareScalars(value, upper.value);
        if (order > 0 || order === 0 && !upper.inclusive)
          return false;
      }
    }
    return true;
  }
  var QueryImpl = class _QueryImpl {
    #source;
    #host;
    #conditions;
    #order;
    #limit;
    #ranges;
    #indexAccess;
    constructor(source, host, conditions = [], order, limit, ranges = [], indexAccess) {
      this.#source = source;
      this.#host = host;
      this.#conditions = conditions;
      this.#order = order;
      this.#limit = limit;
      this.#ranges = ranges;
      this.#indexAccess = indexAccess;
    }
    where(conditions) {
      const snapshot = snapshotConditions(conditions);
      return new _QueryImpl(this.#source, this.#host, [...this.#conditions, ...Object.entries(snapshot)], this.#order, this.#limit, this.#ranges, this.#indexAccess);
    }
    range(field, bounds) {
      const predicate = snapshotRange(String(field), bounds);
      return new _QueryImpl(this.#source, this.#host, this.#conditions, this.#order, this.#limit, [...this.#ranges, predicate], this.#indexAccess);
    }
    orderBy(field, direction) {
      if (direction !== "asc" && direction !== "desc") {
        throw new Error('Query direction must be "asc" or "desc"');
      }
      return new _QueryImpl(this.#source, this.#host, this.#conditions, { field: String(field), direction }, this.#limit, this.#ranges, this.#indexAccess);
    }
    limit(n) {
      if (!Number.isSafeInteger(n) || n < 0) {
        throw new Error("Query limit must be a non-negative safe integer");
      }
      return new _QueryImpl(this.#source, this.#host, this.#conditions, this.#order, n, this.#ranges, this.#indexAccess);
    }
    subscribe(listener, onError) {
      if (typeof listener !== "function") {
        throw new Error("Subscription listener must be a function");
      }
      if (onError !== void 0 && typeof onError !== "function") {
        throw new Error("Subscription onError must be a function");
      }
      const host = this.#host;
      if (host === void 0) {
        throw new Error("This query cannot be subscribed to");
      }
      return host.subscribe(() => this.exec(), (rows) => listener(rows), onError);
    }
    exec() {
      const ranges = this.#ranges;
      const order = this.#order;
      let rows;
      let indexed = false;
      if (ranges.length > 0 && order !== void 0) {
        const access = this.#indexAccess;
        if (access !== void 0 && isRangeIndexEnabled()) {
          const narrow = ranges.find((range) => range.field === order.field);
          if (narrow !== void 0) {
            const rowsOf = access.rows();
            const index = access.index(order.field);
            const entries = index.select(rowsOf, narrow.lower, narrow.upper);
            const candidates = [];
            for (const entry of entries) {
              const row = rowsOf.get(entry.key);
              if (row !== void 0 && matches(row, this.#conditions, ranges)) {
                candidates.push([entry.key, row]);
              }
            }
            rows = candidates;
            indexed = true;
            rangeIndexStats.indexedQueries += 1;
          }
        }
      }
      if (rows === void 0) {
        const scanned = [];
        for (const entry of this.#source()) {
          if (matches(entry[1], this.#conditions, ranges))
            scanned.push(entry);
        }
        rows = scanned;
        if (ranges.length > 0)
          rangeIndexStats.fullScanQueries += 1;
      }
      if (order !== void 0 && (!indexed || order.direction === "desc")) {
        rows.sort((a, b) => {
          const primary = compareField(a[1], b[1], order.field);
          if (primary !== 0) {
            return order.direction === "asc" ? primary : -primary;
          }
          return compareKeys(a[0], b[0]);
        });
      }
      const limit = this.#limit;
      const visible = limit === void 0 || limit >= rows.length ? rows : rows.slice(0, limit);
      return visible.map(([, row]) => copyRecord(row));
    }
  };

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/offline/collection.js
  var OfflineCollectionImpl = class {
    #state;
    #host;
    constructor(state, host) {
      this.#state = state;
      this.#host = host;
    }
    get(id) {
      validateKey(id);
      const stored = this.#state().rows.get(id);
      if (stored === void 0)
        return void 0;
      return copyRecord(stored);
    }
    where(conditions) {
      return new QueryImpl(() => this.#state().rows.entries(), this.#host).where(conditions);
    }
    range(field, bounds) {
      return new QueryImpl(() => this.#state().rows.entries(), this.#host).range(field, bounds);
    }
  };

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/offline/commit-bus.js
  var OfflineCommitBus = class {
    #listeners = /* @__PURE__ */ new Set();
    add(listener) {
      this.#listeners.add(listener);
      return () => {
        this.#listeners.delete(listener);
      };
    }
    clear() {
      this.#listeners.clear();
    }
    notify(commit) {
      for (const listener of [...this.#listeners]) {
        try {
          listener(commit);
        } catch {
        }
      }
    }
  };

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/offline/transaction.js
  function stagedEntries(staged) {
    return {
      *[Symbol.iterator]() {
        for (const [id, entry] of staged) {
          yield [id, entry.row];
        }
      }
    };
  }
  function stagedMatchesOriginal(staged, original) {
    if (staged.size !== original.rows.size)
      return false;
    const stagedIterator = staged.entries();
    const originalIterator = original.rows.entries();
    while (true) {
      const left = stagedIterator.next();
      const right = originalIterator.next();
      if (left.done || right.done)
        return left.done === right.done;
      if (left.value[0] !== right.value[0] || !rowsEqual(left.value[1].row, right.value[1])) {
        return false;
      }
    }
  }
  var OfflineTransactionImpl = class {
    #state;
    #staged = /* @__PURE__ */ new Map();
    #active = true;
    #failure;
    constructor(state) {
      this.#state = state;
    }
    get hasFailed() {
      return this.#failure !== void 0;
    }
    get failure() {
      return this.#failure?.error;
    }
    collection(name) {
      this.#assertUsable();
      try {
        this.#assertCollection(name);
        return new TransactionCollectionImpl(this, name);
      } catch (error) {
        this.#fail(error);
        throw error;
      }
    }
    abort() {
      this.#active = false;
      this.#staged.clear();
    }
    finish() {
      this.#active = false;
      this.#staged.clear();
    }
    read(name, id) {
      this.#assertUsable();
      try {
        validateKey(id);
        const row = this.#rowOf(name, id);
        return row === void 0 ? void 0 : copyRecord(row);
      } catch (error) {
        this.#fail(error);
        throw error;
      }
    }
    query(name, conditions) {
      this.#assertUsable();
      try {
        const snapshot = snapshotConditions(conditions);
        return new TransactionQuery(this, new QueryImpl(() => this.#entries(name), void 0, Object.entries(snapshot)));
      } catch (error) {
        this.#fail(error);
        throw error;
      }
    }
    insert(name, record) {
      this.#assertUsable();
      try {
        const snapshot = snapshotRecord(record);
        const id = snapshot.id;
        if (this.#stagedRowOf(name, id) !== void 0) {
          throw duplicateKeyError(name, id);
        }
        this.#stage(name).set(id, { row: snapshot, sequence: null });
      } catch (error) {
        this.#fail(error);
        throw error;
      }
    }
    update(name, id, patch) {
      this.#assertUsable();
      try {
        validateKey(id);
        const snapshot = snapshotPatch(patch);
        const current = this.#stagedRowOf(name, id);
        if (current === void 0)
          return false;
        const updated = applyPatch(current.row, snapshot);
        if (rowsEqual(current.row, updated))
          return true;
        this.#stage(name).set(id, { row: updated, sequence: current.sequence });
        return true;
      } catch (error) {
        this.#fail(error);
        throw error;
      }
    }
    delete(name, id) {
      this.#assertUsable();
      try {
        validateKey(id);
        if (this.#stagedRowOf(name, id) === void 0)
          return false;
        this.#stage(name).delete(id);
        return true;
      } catch (error) {
        this.#fail(error);
        throw error;
      }
    }
    recordFailure(error) {
      this.#fail(error);
    }
    assertUsable() {
      this.#assertUsable();
    }
    plan(version) {
      this.#assertUsable();
      const changes = /* @__PURE__ */ new Map();
      const operations = [];
      const collections = new Map(this.#state);
      const sequences = /* @__PURE__ */ new Map();
      for (const [name, state] of this.#state) {
        sequences.set(name, state.nextSequence);
      }
      for (const [name, staged] of this.#staged) {
        const original = this.#state.get(name);
        if (original === void 0) {
          throw new OfflineCorruptionError(`Collection "${name}" is not part of the database`);
        }
        if (stagedMatchesOriginal(staged, original))
          continue;
        const nextRows = /* @__PURE__ */ new Map();
        const nextSequences = /* @__PURE__ */ new Map();
        const changed = /* @__PURE__ */ new Map();
        let nextSequence = original.nextSequence;
        for (const [id, entry] of staged) {
          const originalRow = original.rows.get(id);
          const originalSequence = original.sequences.get(id);
          if (entry.sequence === null) {
            const sequence = nextSequence;
            nextSequence += 1;
            if (originalSequence !== void 0) {
              operations.push({
                type: "delete",
                collection: name,
                sequence: originalSequence,
                id
              });
            }
            operations.push({
              type: "put",
              collection: name,
              sequence,
              id,
              value: entry.row
            });
            changed.set(id, { before: originalRow, after: entry.row });
            nextRows.set(id, entry.row);
            nextSequences.set(id, sequence);
            continue;
          }
          if (originalSequence === void 0 || originalSequence !== entry.sequence) {
            throw new OfflineCorruptionError("Transaction sequence state is invalid");
          }
          nextRows.set(id, entry.row);
          nextSequences.set(id, entry.sequence);
          if (!rowsEqual(originalRow, entry.row)) {
            operations.push({
              type: "put",
              collection: name,
              sequence: entry.sequence,
              id,
              value: entry.row
            });
            changed.set(id, { before: originalRow, after: entry.row });
          }
        }
        for (const [id, row] of original.rows) {
          if (staged.has(id))
            continue;
          const sequence = original.sequences.get(id);
          if (sequence === void 0) {
            throw new OfflineCorruptionError("Database record sequence is missing");
          }
          operations.push({ type: "delete", collection: name, sequence, id });
          changed.set(id, { before: row, after: void 0 });
        }
        if (changed.size > 0) {
          changes.set(name, changed);
          collections.set(name, {
            rows: nextRows,
            sequences: nextSequences,
            nextSequence
          });
          sequences.set(name, nextSequence);
        }
      }
      return {
        changed: changes.size > 0,
        version: version + 1,
        changes,
        operations,
        collections,
        sequences: Object.fromEntries(sequences)
      };
    }
    #assertUsable() {
      if (!this.#active) {
        throw new Error("Transaction is no longer active");
      }
      if (this.#failure !== void 0) {
        throw new Error("Transaction has failed and cannot continue");
      }
    }
    #assertCollection(name) {
      if (typeof name !== "string" || name.length === 0) {
        throw new Error("Collection name must be a non-empty string");
      }
      if (!this.#state.has(name)) {
        throw new Error(`Collection "${name}" does not exist`);
      }
    }
    #rowOf(name, id) {
      const staged = this.#staged.get(name);
      if (staged !== void 0)
        return staged.get(id)?.row;
      return this.#state.get(name)?.rows.get(id);
    }
    #stagedRowOf(name, id) {
      const staged = this.#staged.get(name);
      if (staged !== void 0)
        return staged.get(id);
      const original = this.#state.get(name);
      if (original === void 0)
        return void 0;
      const row = original.rows.get(id);
      if (row === void 0)
        return void 0;
      const sequence = original.sequences.get(id);
      if (sequence === void 0) {
        throw new OfflineCorruptionError("Database record sequence is missing");
      }
      return { row, sequence };
    }
    #entries(name) {
      const staged = this.#staged.get(name);
      if (staged !== void 0)
        return stagedEntries(staged);
      const original = this.#state.get(name);
      if (original === void 0) {
        throw new OfflineCorruptionError(`Collection "${name}" is not part of the database`);
      }
      return original.rows.entries();
    }
    #stage(name) {
      const existing = this.#staged.get(name);
      if (existing !== void 0)
        return existing;
      const original = this.#state.get(name);
      if (original === void 0) {
        throw new OfflineCorruptionError(`Collection "${name}" is not part of the database`);
      }
      const staged = /* @__PURE__ */ new Map();
      for (const [id, row] of original.rows) {
        const sequence = original.sequences.get(id);
        if (sequence === void 0) {
          throw new OfflineCorruptionError("Database record sequence is missing");
        }
        staged.set(id, { row, sequence });
      }
      this.#staged.set(name, staged);
      return staged;
    }
    #fail(error) {
      if (this.#failure === void 0) {
        this.#failure = { error };
      }
    }
  };
  var TransactionCollectionImpl = class {
    #transaction;
    #name;
    constructor(transaction, name) {
      this.#transaction = transaction;
      this.#name = name;
    }
    insert(record) {
      this.#transaction.insert(this.#name, record);
    }
    get(id) {
      return this.#transaction.read(this.#name, id);
    }
    update(id, patch) {
      return this.#transaction.update(this.#name, id, patch);
    }
    delete(id) {
      return this.#transaction.delete(this.#name, id);
    }
    where(conditions) {
      return this.#transaction.query(this.#name, conditions);
    }
    range(field, bounds) {
      return this.#transaction.query(this.#name, {}).range(field, bounds);
    }
  };
  var TransactionQuery = class _TransactionQuery {
    #transaction;
    #query;
    constructor(transaction, query) {
      this.#transaction = transaction;
      this.#query = query;
    }
    where(conditions) {
      return this.#guard(() => new _TransactionQuery(this.#transaction, this.#query.where(conditions)));
    }
    range(field, bounds) {
      return this.#guard(() => new _TransactionQuery(this.#transaction, this.#query.range(field, bounds)));
    }
    orderBy(field, direction) {
      return this.#guard(() => new _TransactionQuery(this.#transaction, this.#query.orderBy(field, direction)));
    }
    limit(n) {
      return this.#guard(() => new _TransactionQuery(this.#transaction, this.#query.limit(n)));
    }
    exec() {
      return this.#guard(() => this.#query.exec());
    }
    subscribe() {
      return this.#guard(() => {
        throw new Error("Cannot subscribe to a query created inside db.batch");
      });
    }
    #guard(fn) {
      try {
        this.#transaction.assertUsable();
        return fn();
      } catch (error) {
        this.#transaction.recordFailure(error);
        throw error;
      }
    }
  };

  // ../../../../../../private/tmp/rc1-consumer/node_modules/koidb/dist/offline/index.js
  async function probeOfflineSupport() {
    const hasIndexedDb = typeof indexedDB !== "undefined" && indexedDB !== null;
    const locks = typeof navigator !== "undefined" ? navigator.locks : void 0;
    const hasLocks = locks !== void 0 && locks !== null && typeof locks.request === "function";
    const storage = typeof navigator !== "undefined" ? navigator.storage : void 0;
    const persistApi = storage !== void 0 && typeof storage.persist === "function" && typeof storage.persisted === "function";
    let persisted = null;
    if (persistApi) {
      try {
        persisted = await storage.persisted();
      } catch {
        persisted = null;
      }
    }
    let strictDurability = false;
    if (hasIndexedDb) {
      try {
        strictDurability = await probeStrictDurability();
      } catch {
        strictDurability = false;
      }
    }
    return { indexedDB: hasIndexedDb, locks: hasLocks, persistApi, persisted, strictDurability };
  }
  function buildState(meta, records) {
    const rows = /* @__PURE__ */ new Map();
    const sequences = /* @__PURE__ */ new Map();
    for (const name of meta.collections) {
      rows.set(name, /* @__PURE__ */ new Map());
      sequences.set(name, /* @__PURE__ */ new Map());
    }
    for (const record of records) {
      const collectionRows = rows.get(record.collection);
      const collectionSequences = sequences.get(record.collection);
      if (collectionRows === void 0 || collectionSequences === void 0) {
        throw new OfflineCorruptionError(`Record collection "${record.collection}" is not part of the database`);
      }
      collectionRows.set(record.id, record.value);
      collectionSequences.set(record.id, record.sequence);
    }
    const state = /* @__PURE__ */ new Map();
    for (const name of meta.collections) {
      const collectionRows = rows.get(name);
      const collectionSequences = sequences.get(name);
      const nextSequence = meta.sequences[name];
      if (collectionRows === void 0 || collectionSequences === void 0 || typeof nextSequence !== "number") {
        throw new OfflineCorruptionError(`Collection "${name}" has no sequence state`);
      }
      state.set(name, {
        rows: collectionRows,
        sequences: collectionSequences,
        nextSequence
      });
    }
    return state;
  }
  function isThenable2(value) {
    if ((typeof value !== "object" || value === null) && typeof value !== "function") {
      return false;
    }
    try {
      return typeof Reflect.get(value, "then") === "function";
    } catch {
      return true;
    }
  }
  function neutraliseThenable(value) {
    try {
      Promise.resolve(value).catch(() => {
      });
    } catch {
    }
  }
  var OfflineDatabaseImpl = class {
    name;
    dbId;
    formatVersion;
    collections;
    #meta;
    #state;
    #version;
    #db;
    #lock;
    #commitBus = new OfflineCommitBus();
    #subscriptions = new SubscriptionStore();
    #queue = Promise.resolve();
    #batchActive = false;
    #activeTransaction;
    #closing;
    constructor(meta, db, lock, committed) {
      this.name = meta.name;
      this.dbId = meta.dbId;
      this.formatVersion = meta.formatVersion;
      this.collections = Object.freeze([...meta.collections]);
      this.#meta = meta;
      this.#state = buildState(meta, committed);
      this.#version = meta.version;
      this.#db = db;
      this.#lock = lock;
      this.#commitBus.add(() => {
        this.#subscriptions.publish();
      });
    }
    subscribe(evaluate, listener, onError) {
      if (this.#closing !== void 0) {
        throw new Error("Database is closed");
      }
      if (this.#batchActive) {
        const error = new Error("Subscriptions are not allowed inside db.batch");
        this.#activeTransaction?.recordFailure(error);
        throw error;
      }
      return this.#subscriptions.subscribe(evaluate, listener, onError);
    }
    get version() {
      if (this.#closing !== void 0) {
        throw new Error("Database is closed");
      }
      return this.#version;
    }
    collection(name) {
      if (this.#closing !== void 0) {
        throw new Error("Database is closed");
      }
      this.#assertCollection(name);
      return new OfflineCollectionImpl(() => {
        if (this.#closing !== void 0) {
          throw new Error("Database is closed");
        }
        const state = this.#state.get(name);
        if (state === void 0) {
          throw new Error(`Collection "${name}" does not exist`);
        }
        return state;
      }, this);
    }
    // Internal seam for #11; not part of the public OfflineDatabase interface yet.
    onCommit(listener) {
      return this.#commitBus.add(listener);
    }
    batch(fn) {
      if (this.#closing !== void 0) {
        return Promise.reject(new Error("Database is closed"));
      }
      if (this.#batchActive) {
        const error = new Error("Nested db.batch is not allowed");
        this.#activeTransaction?.recordFailure(error);
        throw error;
      }
      if (typeof fn !== "function") {
        throw new TypeError("db.batch requires a callback function");
      }
      const run = this.#queue.then(() => this.#runBatch(fn));
      this.#queue = run.then(() => void 0, () => void 0);
      return run;
    }
    async exportBackup() {
      if (this.#closing !== void 0) {
        throw new Error("Database is closed");
      }
      try {
        const snapshot = await readDatabaseSnapshot(this.#db, this.name);
        if (snapshot.meta.dbId !== this.dbId) {
          throw new OfflineCorruptionError("Database identity changed");
        }
        return await createBackup(snapshot.meta, snapshot.records);
      } catch (error) {
        throw toOfflineError(error);
      }
    }
    close() {
      this.#closing ??= (async () => {
        this.#subscriptions.close();
        this.#commitBus.clear();
        await this.#queue.catch(() => {
        });
        try {
          this.#db.close();
        } finally {
          await this.#lock.release();
        }
      })();
      return this.#closing;
    }
    async #runBatch(fn) {
      const transaction = new OfflineTransactionImpl(this.#state);
      this.#batchActive = true;
      this.#activeTransaction = transaction;
      const facade = {
        collection(name) {
          return transaction.collection(name);
        }
      };
      try {
        const result = fn(facade);
        if (isThenable2(result)) {
          neutraliseThenable(result);
          transaction.abort();
          throw new Error("db.batch callback must not return a thenable");
        }
        if (transaction.hasFailed) {
          const failure = transaction.failure;
          transaction.abort();
          throw failure;
        }
        let plan;
        try {
          plan = transaction.plan(this.#version);
        } catch (error) {
          transaction.abort();
          throw error;
        }
        transaction.finish();
        if (!plan.changed) {
          return { version: this.#version };
        }
        this.#batchActive = false;
        this.#activeTransaction = void 0;
        return await this.#commitPlan(plan);
      } finally {
        this.#batchActive = false;
        this.#activeTransaction = void 0;
      }
    }
    #commitPlan(plan) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const fail = (error) => {
          if (settled)
            return;
          settled = true;
          reject(toOfflineError(error));
        };
        let transaction;
        try {
          transaction = this.#db.transaction([RECORD_STORE, META_STORE], "readwrite", { durability: "strict" });
        } catch (error) {
          fail(error);
          return;
        }
        transaction.oncomplete = () => {
          if (settled)
            return;
          settled = true;
          this.#meta = {
            ...this.#meta,
            sequences: plan.sequences,
            version: plan.version
          };
          this.#state = plan.collections;
          this.#version = plan.version;
          this.#commitBus.notify({
            version: plan.version,
            changes: plan.changes
          });
          resolve({ version: plan.version });
        };
        transaction.onerror = () => {
          fail(transaction.error ?? new OfflineCorruptionError("Commit transaction failed"));
        };
        transaction.onabort = () => {
          fail(transaction.error ?? new OfflineCorruptionError("Commit transaction aborted"));
        };
        const metaStore = transaction.objectStore(META_STORE);
        const metaRequest = metaStore.get(META_KEY);
        metaRequest.onsuccess = () => {
          if (settled)
            return;
          try {
            const raw = metaRequest.result;
            if (raw === void 0) {
              throw new OfflineCorruptionError("Database metadata is missing");
            }
            const persisted = parseMeta(raw, this.name);
            if (persisted.dbId !== this.dbId) {
              throw new OfflineCorruptionError("Database identity changed");
            }
            if (persisted.version !== this.#version) {
              throw new OfflineConflictError("Database version changed before commit");
            }
            const recordStore = transaction.objectStore(RECORD_STORE);
            for (const operation of plan.operations) {
              const key = [
                operation.collection,
                operation.sequence,
                operation.id
              ];
              if (operation.type === "delete") {
                recordStore.delete(key);
              } else {
                recordStore.put(operation.value, key);
              }
            }
            metaStore.put({
              ...this.#meta,
              sequences: plan.sequences,
              version: plan.version
            }, META_KEY);
          } catch (error) {
            try {
              transaction.abort();
            } catch {
            }
            fail(error);
          }
        };
      });
    }
    #assertCollection(name) {
      if (typeof name !== "string" || name.length === 0) {
        throw new Error("Collection name must be a non-empty string");
      }
      if (!this.#state.has(name)) {
        throw new Error(`Collection "${name}" does not exist`);
      }
    }
  };
  function validateName(value) {
    if (typeof value !== "string" || value.length === 0) {
      throw new TypeError("Database name must be a non-empty string");
    }
    return value;
  }
  function normalizeCollections(value) {
    if (value === void 0)
      return [];
    if (!Array.isArray(value)) {
      throw new TypeError("Database collections must be an array");
    }
    const collections = [];
    const seen = /* @__PURE__ */ new Set();
    for (const collection of value) {
      if (typeof collection !== "string" || collection.length === 0) {
        throw new TypeError("Collection names must be non-empty strings");
      }
      if (seen.has(collection)) {
        throw new TypeError(`Collection "${collection}" is listed twice`);
      }
      seen.add(collection);
      collections.push(collection);
    }
    return collections;
  }
  function requireBasicSupport() {
    if (typeof indexedDB === "undefined" || indexedDB === null) {
      throw new OfflineCapabilityError("IndexedDB is not available");
    }
    requireLockSupport();
    requirePersistenceApi();
  }
  async function requireDurabilityAndPersistence() {
    await ensureStrictDurability();
    await requestPersistence();
  }
  async function createOfflineDb(options) {
    const name = validateName(options?.name);
    const collections = normalizeCollections(options?.collections);
    requireBasicSupport();
    const lock = await acquireLock(name);
    const idbName = databaseName(name);
    let db;
    let created = false;
    try {
      if (await databaseExists(idbName)) {
        throw new OfflineAlreadyExistsError(`Database "${name}" already exists`);
      }
      await requireDurabilityAndPersistence();
      const meta = createMeta(name, collections);
      db = await openNewDb(idbName);
      created = true;
      await writeMeta(db, meta);
      const committed = await readCommittedRecords(db, meta.collections, meta.sequences);
      return new OfflineDatabaseImpl(meta, db, lock, committed);
    } catch (error) {
      db?.close();
      if (created) {
        await deleteDatabase(idbName).catch(() => {
        });
      }
      await lock.release().catch(() => {
      });
      throw toOfflineError(error);
    }
  }
  async function openOfflineDb(options) {
    const name = validateName(options?.name);
    requireBasicSupport();
    const lock = await acquireLock(name);
    const idbName = databaseName(name);
    let db;
    try {
      if (!await databaseExists(idbName)) {
        throw new OfflineNotFoundError(`Database "${name}" does not exist`);
      }
      db = await openExistingDb(idbName);
      if (db === null) {
        throw new OfflineNotFoundError(`Database "${name}" does not exist`);
      }
      const opened = db;
      if (!opened.objectStoreNames.contains(META_STORE)) {
        throw new OfflineCorruptionError(`Database "${name}" has no metadata store`);
      }
      const rawMeta = await readMeta(opened);
      if (rawMeta === void 0) {
        throw new OfflineNotFoundError(`Database "${name}" has no metadata`);
      }
      const meta = parseMeta(rawMeta, name);
      if (opened.version > FORMAT_VERSION) {
        throw new OfflineFormatTooNewError(`Database schema version ${opened.version} is newer than supported version ${FORMAT_VERSION}`);
      }
      const committed = await readCommittedRecords(opened, meta.collections, meta.sequences);
      await requireDurabilityAndPersistence();
      return new OfflineDatabaseImpl(meta, opened, lock, committed);
    } catch (error) {
      db?.close();
      await lock.release().catch(() => {
      });
      throw toOfflineError(error);
    }
  }
  async function restoreBackup(backup, options) {
    const name = validateName(options?.name);
    requireBasicSupport();
    const validated = await validateBackup(backup);
    const lock = await acquireLock(name);
    const idbName = databaseName(name);
    let db;
    let created = false;
    try {
      if (await databaseExists(idbName)) {
        throw new OfflineAlreadyExistsError(`Database "${name}" already exists`);
      }
      await requireDurabilityAndPersistence();
      const meta = {
        formatVersion: validated.meta.formatVersion,
        dbId: validated.meta.dbId,
        name,
        collections: [...validated.meta.collections],
        sequences: { ...validated.meta.sequences },
        version: validated.meta.version,
        createdAt: validated.meta.createdAt
      };
      db = await openNewDb(idbName);
      created = true;
      await writeDatabaseSnapshot(db, meta, validated.records);
      const verified = await readDatabaseSnapshot(db, name);
      if (snapshotFingerprint(verified.meta, verified.records) !== snapshotFingerprint(meta, validated.records)) {
        throw new OfflineCorruptionError("Restored database does not match the backup");
      }
      return new OfflineDatabaseImpl(verified.meta, db, lock, verified.records);
    } catch (error) {
      db?.close();
      if (created) {
        await deleteDatabase(idbName).catch(() => {
        });
      }
      await lock.release().catch(() => {
      });
      throw toOfflineError(error);
    }
  }
  return __toCommonJS(offline_exports);
})();
