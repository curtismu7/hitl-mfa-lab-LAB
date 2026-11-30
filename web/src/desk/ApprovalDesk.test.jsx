import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../api", () => ({ getPolicy: vi.fn(), runTool: vi.fn(), respondConsent: vi.fn(), startMfa: vi.fn(), verifyMfa: vi.fn(), startPush: vi.fn(), pollPush: vi.fn(), respondPush: vi.fn(), bcAuthorize: vi.fn(), respondCiba: vi.fn(), expireCiba: vi.fn() }));
import * as api from "../api";
import ApprovalDesk from "./ApprovalDesk.jsx";

const held = { ok: false, status: 428, body: { error: "mcp_hitl_required", challengeId: "consent-1", reason: "amount 375 requires human consent before it runs" } };
const sent = { ok: true, status: 200, body: { decision: "PERMIT", reason: "Permitted.", receipt: "rc-1" } };

beforeEach(() => {
  vi.resetAllMocks();
  api.getPolicy.mockResolvedValue({ bands: { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 } });
  api.respondConsent.mockResolvedValue({ ok: true, body: { receipt: { id: "rc-1" } } });
});

async function open() {
  const user = userEvent.setup();
  render(<ApprovalDesk />);
  await screen.findByText("Pay invoice INV-2291 to Northwind Supplies");
  return user;
}

describe("ApprovalDesk", () => {
  it("holds a consent-band call, takes the approval, spends the receipt once, and sends a replay back to the person", async () => {
    const user = await open();
    api.runTool.mockResolvedValueOnce(held);
    await user.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByText("Approve this payment?");
    expect(api.runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 375 }, { retry: false });

    await user.click(screen.getByRole("button", { name: "Approve $375" }));
    await screen.findByText("Approved. The agent now holds a receipt.");
    expect(api.respondConsent).toHaveBeenCalledWith({ challengeId: "consent-1", decision: "approved" });

    api.runTool.mockResolvedValueOnce(sent);
    await user.click(screen.getByRole("button", { name: "Execute $375" }));
    await screen.findByText("Receipt rc-1 is now spent.");
    expect(api.runTool).toHaveBeenLastCalledWith({ tool: "create_transfer", amount: 375 }, { retry: true });

    api.runTool.mockResolvedValueOnce({ ...held, body: { ...held.body, challengeId: "consent-2" } });
    await user.click(screen.getByRole("button", { name: "Replay the same call" }));
    expect((await screen.findAllByText(/already spent/)).length).toBeGreaterThanOrEqual(2); // banner and log
    expect(screen.getByText("Approve this payment?")).toBeInTheDocument();
  });

  it("explains that an approval does not carry over to a larger amount", async () => {
    const user = await open();
    api.runTool.mockResolvedValueOnce(held);
    await user.click(screen.getByRole("button", { name: "Send request" }));
    await user.click(await screen.findByRole("button", { name: "Approve $375" }));
    api.runTool.mockResolvedValueOnce({ ...held, body: { ...held.body, challengeId: "consent-2" } });
    await user.click(await screen.findByRole("button", { name: "Raise the amount by $100" }));
    expect((await screen.findAllByText("The approval covers $375 and the call says $475. It does not carry over.")).length).toBeGreaterThanOrEqual(2); // banner and log
  });

  it("says so when Real mode is on, because the desk always runs the mock gate", async () => {
    render(<ApprovalDesk mode="real" />);
    expect(await screen.findByRole("note")).toHaveTextContent("always runs the lab's mock gate");
  });

  it("shows no Real-mode note in Mock", async () => {
    await open();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("shows a hard deny with no approval prompt", async () => {
    const user = await open();
    api.runTool.mockResolvedValueOnce({ ok: false, status: 403, body: { decision: "DENY", reason: "amount 2500 exceeds the hard limit of 2000" } });
    await user.click(screen.getByRole("button", { name: "$2,500 Wire transfer" }));
    await user.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByText("$2,500 was refused by policy");
    expect(screen.queryByText("Approve this payment?")).not.toBeInTheDocument();
    expect(api.respondConsent).not.toHaveBeenCalled();
  });

  it("keeps an MFA-band call held until the device code is accepted", async () => {
    const user = await open();
    api.runTool.mockResolvedValueOnce({ ok: false, status: 428, body: { error: "mcp_step_up_required", reason: "step up" } });
    api.startMfa.mockResolvedValueOnce({ ok: true, body: { challenge: { id: "mfa-1" } } });
    api.verifyMfa.mockResolvedValueOnce({ ok: false, body: { detail: "wrong code" } }).mockResolvedValueOnce({ ok: true, body: { receipt: { id: "mfa-rc" } } });
    await user.click(screen.getByRole("button", { name: "$1,250 Payroll correction" }));
    await user.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByText("Confirm this payment on your device");
    const verify = screen.getByRole("button", { name: "Verify and approve" });
    expect(verify).toBeDisabled();
    await user.type(screen.getByLabelText("Device code"), "000000");
    await user.click(verify);
    await screen.findByRole("alert");
    expect(screen.getByText("Confirm this payment on your device")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Device code"));
    await user.type(screen.getByLabelText("Device code"), "123123");
    await user.click(screen.getByRole("button", { name: "Verify and approve" }));
    await waitFor(() => expect(screen.getByText("Approved. The agent now holds a receipt.")).toBeInTheDocument());
    expect(api.verifyMfa).toHaveBeenLastCalledWith({ challengeId: "mfa-1", otp: "123123" });
  });

  describe("declared step-up methods", () => {
    const pushHeld = { ok: false, status: 428, body: { error: "mcp_step_up_required", step_up_method: "pingid-push", reason: "push needed" } };
    const cibaHeld = { ok: false, status: 428, body: { error: "ciba_required", step_up_method: "ciba", reason: "ciba needed" } };
    const startPushOk = () => api.startPush.mockResolvedValueOnce({ ok: true, body: { challenge: { id: "push-0001", bindingMessage: "Approve $375 transfer" } } });
    const startCibaOk = () => api.bcAuthorize.mockResolvedValueOnce({ ok: true, body: { auth_req_id: "ciba-1", binding_message: "Approve $375 transfer" } });

    it("declares the method on the agent's call and spends the push receipt after the phone approves", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce(pushHeld); startPushOk();
      api.respondPush.mockResolvedValueOnce({ ok: true, body: {} });
      api.pollPush.mockResolvedValueOnce({ status: "verified", receipt: { id: "push-rc" } });
      await user.click(screen.getByRole("radio", { name: "PingID push" }));
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await screen.findByText("Approve the PingID push");
      expect(api.runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 375, step_up_method: "pingid-push" }, { retry: false });
      expect(api.startPush).toHaveBeenCalledWith({ amount: 375 });
      expect(screen.getByText("Approve $375 transfer")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Approve on the phone" }));
      await screen.findByText("Approved. The agent now holds a receipt.");
      expect(api.respondPush).toHaveBeenCalledWith("push-0001", "approved");
      api.runTool.mockResolvedValueOnce(sent);
      await user.click(screen.getByRole("button", { name: "Execute $375" }));
      expect(api.runTool).toHaveBeenLastCalledWith({ tool: "create_transfer", amount: 375, step_up_method: "pingid-push" }, { retry: true });
      await screen.findByText("Receipt push-rc is now spent.");
    });

    it("refuses the agent when the person answers 'No, it's not me' on the push", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce(pushHeld); startPushOk();
      api.respondPush.mockResolvedValueOnce({ ok: true, body: {} });
      await user.click(screen.getByRole("radio", { name: "PingID push" }));
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await user.click(await screen.findByRole("button", { name: "No, it's not me" }));
      await screen.findByText("You denied $375");
      expect(api.respondPush).toHaveBeenCalledWith("push-0001", "denied");
      expect(api.pollPush).not.toHaveBeenCalled();
    });

    it("shows an expired push as expired, with no receipt", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce(pushHeld); startPushOk();
      api.respondPush.mockResolvedValueOnce({ ok: false, status: 409, body: { detail: "the push is already expired: a decided push cannot be changed" } });
      await user.click(screen.getByRole("radio", { name: "PingID push" }));
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await user.click(await screen.findByRole("button", { name: "Approve on the phone" }));
      await screen.findByText("The push for $375 expired");
      expect(screen.queryByText("Approved. The agent now holds a receipt.")).not.toBeInTheDocument();
    });

    it("takes a CIBA approval, and the approval receipt comes from the answer", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce(cibaHeld); startCibaOk();
      api.respondCiba.mockResolvedValueOnce({ ok: true, body: { status: "approved", receiptId: "hitl-rc" } });
      await user.click(screen.getByRole("radio", { name: "CIBA phone approval" }));
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await screen.findByText("Approve on your phone");
      expect(api.runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 375, step_up_method: "ciba" }, { retry: false });
      await user.click(screen.getByRole("button", { name: "Approve on the phone" }));
      await screen.findByText("Approved. The agent now holds a receipt.");
      expect(api.respondCiba).toHaveBeenCalledWith({ authReqId: "ciba-1", decision: "approved" });
    });

    it("lets a CIBA request expire and ends with no receipt", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce(cibaHeld); startCibaOk();
      api.expireCiba.mockResolvedValueOnce({ ok: true, body: { status: "expired" } });
      await user.click(screen.getByRole("radio", { name: "CIBA phone approval" }));
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await user.click(await screen.findByRole("button", { name: "Let it expire" }));
      await screen.findByText("The approval request for $375 expired");
      expect(api.expireCiba).toHaveBeenCalledWith("ciba-1");
    });

    it("treats an approve that comes back expired as expired", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce(cibaHeld); startCibaOk();
      api.respondCiba.mockResolvedValueOnce({ ok: true, body: { status: "expired" } });
      await user.click(screen.getByRole("radio", { name: "CIBA phone approval" }));
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await user.click(await screen.findByRole("button", { name: "Approve on the phone" }));
      await screen.findByText("The approval request for $375 expired");
    });

    it("locks the method once a request is in flight and keeps 'By amount' as the default", async () => {
      const user = await open();
      expect(screen.getByRole("radio", { name: "By amount" })).toHaveAttribute("aria-checked", "true");
      api.runTool.mockResolvedValueOnce(held);
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await screen.findByText("Approve this payment?");
      expect(screen.getByRole("radio", { name: "PingID push" })).toBeDisabled();
      expect(api.runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 375 }, { retry: false });
    });
  });

  describe("review fixes", () => {
    it("ignores an answer that comes back after Start over, instead of landing on a half-empty approved view", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce(held);
      await user.click(screen.getByRole("button", { name: "Send request" }));
      let release;
      api.respondConsent.mockReturnValueOnce(new Promise((r) => { release = r; }));
      await user.click(await screen.findByRole("button", { name: "Approve $375" }));
      await user.click(screen.getByRole("button", { name: "Start over" }));
      release({ ok: true, body: { receipt: { id: "late-rc" } } });
      await waitFor(() => expect(screen.getByRole("button", { name: "Send request" })).toBeEnabled());
      expect(screen.queryByText("Approved. The agent now holds a receipt.")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Execute/ })).not.toBeInTheDocument();
    });

    it("clears a stale wrong-code alert when the approver then denies", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce({ ok: false, status: 428, body: { error: "mcp_step_up_required", reason: "step up" } });
      api.startMfa.mockResolvedValueOnce({ ok: true, body: { challenge: { id: "mfa-1" } } });
      api.verifyMfa.mockResolvedValueOnce({ ok: false, body: { detail: "wrong code" } });
      api.respondConsent.mockResolvedValue({ ok: true, body: {} });
      await user.click(screen.getByRole("button", { name: "$1,250 Payroll correction" }));
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await user.type(await screen.findByLabelText("Device code"), "000000");
      await user.click(screen.getByRole("button", { name: "Verify and approve" }));
      await screen.findByRole("alert");
      await user.click(screen.getByRole("button", { name: "Deny" }));
      await screen.findByText(/You denied/);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("lets the keyboard walk through a band narrower than the slider's steps", async () => {
      api.getPolicy.mockResolvedValue({ bands: { confirmUsd: 250, mfaUsd: 300, denyCeilingUsd: 2000 } });
      const user = await open();
      await user.click(screen.getByRole("button", { name: /Vendor invoice/ }));
      const slider = screen.getByRole("slider", { name: "Transfer amount" });
      const before = slider.getAttribute("aria-valuenow");
      slider.focus();
      await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
      expect(Number(slider.getAttribute("aria-valuenow"))).toBeGreaterThan(Number(before));
    });
  });

  describe("accessibility", () => {
    it("gives the amount slider an accessible name and a value text on the focusable thumb", async () => {
      await open();
      const slider = screen.getByRole("slider", { name: "Transfer amount" });
      expect(slider).toHaveAttribute("aria-valuetext", "$375");
    });

    it("announces state changes in a status region, and says nothing on first load", async () => {
      const user = await open();
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("");
      api.runTool.mockResolvedValueOnce(held);
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await screen.findByText("Approve this payment?");
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Approve this payment? $375. Waiting for the approver."));
    });

    it("moves keyboard focus to the approver card when the flow changes state, and not on first load", async () => {
      const user = await open();
      expect(screen.getByRole("region", { name: "Approver view" })).not.toHaveFocus();
      api.runTool.mockResolvedValueOnce(held);
      await user.click(screen.getByRole("button", { name: "Send request" }));
      await screen.findByText("Approve this payment?");
      await waitFor(() => expect(screen.getByRole("region", { name: "Approver view" })).toHaveFocus());
    });

    it("makes the scrolling decision log reachable and named for keyboard users", async () => {
      await open();
      const log = screen.getByRole("list", { name: "Decision log, newest first" });
      expect(log).toHaveAttribute("tabindex", "0");
    });

    it("ties the demo-code hint to the device-code field", async () => {
      const user = await open();
      api.runTool.mockResolvedValueOnce({ ok: false, status: 428, body: { error: "mcp_step_up_required", reason: "step up" } });
      api.startMfa.mockResolvedValueOnce({ ok: true, body: { challenge: { id: "mfa-1" } } });
      await user.click(screen.getByRole("button", { name: "$1,250 Payroll correction" }));
      await user.click(screen.getByRole("button", { name: "Send request" }));
      const input = await screen.findByLabelText("Device code");
      expect(document.getElementById(input.getAttribute("aria-describedby"))).toHaveTextContent("123123");
    });
  });
});
