import { guestDispatchCallMatches, isWellFormedGuestSigningSecret } from "../_shared/guest-dispatch-access.ts"

Deno.test("Edge rejects absent and malformed guest signing keys", () => {
  for (const value of [undefined, "", " ".repeat(64), "not-hex".repeat(10), "ab".repeat(31), "a".repeat(65), "ab".repeat(65)]) {
    if (isWellFormedGuestSigningSecret(value)) throw new Error("invalid guest binding accepted")
  }
  for (const bytes of [32, 64]) {
    if (!isWellFormedGuestSigningSecret("ab".repeat(bytes))) throw new Error("valid guest binding rejected")
  }
})

const dispatch = {
  id: "dispatch-1",
  call_id: "call-9",
  cloudflare_room_id: "room-abc",
  assigned_doctor_id: "doctor-7",
  status: "matched",
}
const guest = { callId: "dispatch-1", roomId: "room-abc" }
const call = { id: "call-9", room_id: "room-abc", doctor_id: "doctor-7" }

Deno.test("pharmacy guest token resolves dispatch id to linked calls.id", () => {
  if (!guestDispatchCallMatches(dispatch, guest, call)) {
    throw new Error("accepted pharmacy dispatch did not resolve its linked call")
  }
})

Deno.test("accepted matched dispatch can enter the linked call", () => {
  if (!guestDispatchCallMatches(dispatch, guest, call)) {
    throw new Error("accepted matched dispatch must be allowed into its linked call")
  }
})

Deno.test("in-call dispatch remains authorized", () => {
  if (!guestDispatchCallMatches({ ...dispatch, status: "in_call" }, guest, call)) {
    throw new Error("in-call dispatch must retain media access")
  }
})

Deno.test("searching or unaccepted dispatch cannot enter media", () => {
  if (guestDispatchCallMatches({ ...dispatch, status: "searching" }, guest, call)) {
    throw new Error("searching dispatch must not receive media access")
  }
})

Deno.test("pharmacy guest token cannot cross doctor, room or call bindings", () => {
  if (guestDispatchCallMatches(dispatch, guest, { ...call, doctor_id: "other-doctor" })) {
    throw new Error("cross-doctor call binding was accepted")
  }
  if (guestDispatchCallMatches(dispatch, guest, { ...call, room_id: "other-room" })) {
    throw new Error("cross-room call binding was accepted")
  }
  if (guestDispatchCallMatches(dispatch, guest, { ...call, id: "other-call" })) {
    throw new Error("cross-call binding was accepted")
  }
})

Deno.test("legacy guest callId tokens remain valid through the same linked identity", () => {
  const legacyDispatch = { ...dispatch, id: "call-9", call_id: "call-9" }
  if (!guestDispatchCallMatches(legacyDispatch, { ...guest, callId: "call-9" }, call)) {
    throw new Error("legacy callId token was rejected")
  }
})
