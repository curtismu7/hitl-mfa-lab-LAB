import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../api", () => ({ getPolicy: vi.fn(), runTool: vi.fn(), respondConsent: vi.fn(), startMfa: vi.fn(), verifyMfa: vi.fn() }));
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
});
