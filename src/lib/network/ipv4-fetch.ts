import { Agent, fetch as undiciFetch } from "undici";

const dispatcher = new Agent({ connect: { family: 4, autoSelectFamily: false, timeout: 8000 } });

export const ipv4Fetch: typeof fetch = (input, init) => {
  const options = init as Parameters<typeof undiciFetch>[1];
  return undiciFetch(input as Parameters<typeof undiciFetch>[0], {
    ...options,
    dispatcher,
  }) as unknown as Promise<Response>;
};
