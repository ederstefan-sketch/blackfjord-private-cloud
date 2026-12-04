import WebSocket from "ws";

export const webSocketTransport = WebSocket as unknown as
  NonNullable<Parameters<typeof import("@supabase/supabase-js").createClient>[2]>["realtime"] extends { transport?: infer T }
    ? T
    : never;
