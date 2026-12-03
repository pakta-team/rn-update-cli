/**
 * [INPUT]: 接收请求地址、HTTP 状态和运行时的异常链。
 * [OUTPUT]: 创建请求错误和网络诊断。展示地址前移除凭据与签名。
 * [POS]: CLI 请求与对象上传共用错误出口。网络原因只追加系统错误码。
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { t } from './i18n';

/** Remove credentials, query signatures and fragments before logging a URL. */
export function redactRequestUrl(requestUrl: string): string {
  try {
    const parsed = new URL(requestUrl);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}${
      parsed.search ? '?<redacted>' : ''
    }`;
  } catch {
    const secretStart = requestUrl.search(/[?#]/);
    return secretStart < 0
      ? requestUrl
      : `${requestUrl.slice(0, secretStart)}?<redacted>`;
  }
}

export function createRequestError(
  error: unknown,
  requestUrl: string,
  status?: number,
) {
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : String(error);
  const cause =
    error instanceof Error || (typeof error === 'object' && error !== null)
      ? error
      : undefined;
  const requestError = new Error(
    `${message}\nURL: ${redactRequestUrl(requestUrl)}`,
    cause === undefined ? undefined : { cause },
  ) as Error & {
    status?: number;
  };
  requestError.status = status;
  return requestError;
}

const PROXY_ERROR_PATTERNS = [
  'socket disconnected before secure TLS connection',
  'ECONNRESET',
  'ECONNREFUSED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'CERT_HAS_EXPIRED',
  'self signed certificate',
  'proxy',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  // DNS: offline, or a proxy/VPN that hijacks name resolution
  'ENOTFOUND',
  'EAI_AGAIN',
  // undici's own connect/socket failures (Node's fetch)
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  // a TLS-inspecting corporate proxy re-signing with an untrusted root
  'UNABLE_TO_GET_ISSUER_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
];

export function networkError(error: unknown, url: string): Error {
  const base = createRequestError(error, url);
  const seen = new Set<unknown>();
  const pending: unknown[] = [error];
  const codes = new Set<string>();
  let needsHint = false;
  while (pending.length) {
    const item = pending.pop();
    if (item == null || seen.has(item)) continue;
    seen.add(item);
    const node =
      typeof item === 'object' ? (item as NodeJS.ErrnoException) : undefined;
    const code = node?.code;
    if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(code))
      codes.add(code);
    const diagnostic = [
      node?.name,
      code,
      node?.message ?? (typeof item === 'string' ? item : ''),
    ]
      .join(' ')
      .toLowerCase();
    needsHint ||= PROXY_ERROR_PATTERNS.some((p) =>
      diagnostic.includes(p.toLowerCase()),
    );
    if (item instanceof AggregateError) {
      for (const child of item.errors) pending.push(child);
    }
    if (node?.cause != null) pending.push(node.cause);
  }
  if (!needsHint && !codes.size) return base;
  const detail = [...codes]
    .filter((code) => !base.message.includes(code))
    .join(', ');
  const hints = needsHint
    ? `\n\n${t('proxyNetworkError')}\n${t('proxyNetworkErrorTips')}`
    : '';
  return new Error(`${base.message}${detail ? ` (${detail})` : ''}${hints}`, {
    cause: base,
  });
}
