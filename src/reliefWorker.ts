import type { ReliefReply, ReliefRequest } from "./relief";
import { buildRelief } from "./reliefGeometry";

const context = self as unknown as {
  onmessage: (event: MessageEvent<ReliefRequest>) => void;
  postMessage: (reply: ReliefReply) => void;
};
const requests = new Map<number, AbortController>();

context.onmessage = async ({ data }) => {
  const { id } = data;
  if ("abort" in data) {
    requests.get(id)?.abort();
    return;
  }
  const controller = new AbortController();
  requests.set(id, controller);
  try {
    const artwork = await buildRelief(
      data.options,
      controller.signal,
      (completed, total) => context.postMessage({ id, completed, total }),
    );
    if (!controller.signal.aborted) context.postMessage({ id, artwork });
  } catch (error) {
    if (!controller.signal.aborted) {
      context.postMessage({
        id,
        error:
          error instanceof Error
            ? error.message
            : "The relief map could not be loaded.",
      });
    }
  } finally {
    requests.delete(id);
  }
};
