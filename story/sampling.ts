/** One compatibility retry, only on a provider's explicit parameter rejection.
 * Statuses for capacity, auth, transport and JSON errors are never retried
 * here. Both requests share one deadline. No error body reaches the player. */
export async function chatRequest(
  body: Record<string, unknown>,
  post: (data: Record<string, unknown>) => Promise<Response>,
  signal?: AbortSignal
): Promise<{ response: Response; omitted?: string[] }> {
  const response = await post(body);
  if (![400, 422].includes(response.status)) return { response };
  const error = await response
    .json()
    .then((x) => x?.error)
    .catch(() => null);
  const message = typeof error === 'string' ? error : typeof error?.message === 'string' ? error.message : '';
  if (
    !/^(?:unsupported_value|unsupported_parameter|unknown_parameter)$/.test(error?.code ?? '') &&
    !/unsupported|not supported|does not support|not allowed|not permitted|unknown parameter|unrecognized (?:request )?argument|only the default|不支持|不可设置/i.test(
      message
    )
  )
    return { response };
  const omitted = ['temperature', 'max_tokens', 'max_completion_tokens'].filter(
    (k) =>
      Object.hasOwn(body, k) &&
      (error?.param ? error.param === k : new RegExp('\\b' + k + '\\b', 'i').test(message))
  );
  if (!omitted.length) return { response };
  signal?.throwIfAborted();
  const compatible = { ...body };
  for (const k of omitted) delete compatible[k];
  return { response: await post(compatible), omitted };
}
