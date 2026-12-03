interface Window {
  __bananadbBrowser?: {
    ok: boolean;
    checks: number;
    failures: string[];
  };
  __bananadbConsumer?: {
    ok: boolean;
    stringKey?: string;
    numberKey?: string;
  };
}
