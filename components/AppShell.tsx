"use client";

import type { ReactNode } from "react";

import { s } from "@/lib/css";
import {
  deriveMeta,
  deriveSavedGroups,
  deriveThreadTypes,
  deriveWorkflowChrome,
} from "@/lib/derive";
import { DEV_AUTH_BYPASS } from "@/lib/auth/devBypass";
import { provenanceFor } from "@/lib/data";
import { useApp } from "@/lib/store";
import { useAnnotations } from "@/lib/useAnnotations";
import { AssistantPanel } from "./AssistantPanel";
import { DeepenPanel } from "./DeepenPanel";
import { PlanOverlay } from "./PlanOverlay";
import { ThreadIcon } from "./ThreadIcon";
import { Atlas } from "./screens/Atlas";
import { FocusThread } from "./screens/FocusThread";
import { ReviewThread } from "./screens/ReviewThread";
import { Surface } from "./screens/Surface";

export interface SessionUser {
  name: string;
  email: string;
  avatarUrl: string | null;
}

const DEMO_BTN = s`background:var(--strip-2);border:1px solid var(--strip-bd);color:var(--strip-ink);border-radius:6px;padding:4px 9px;font-size:13px;cursor:pointer`;

function AnnotationStrip() {
  const app = useApp();
  const { metaView, metaState } = deriveMeta(app.view, app);
  return (
    <div
      style={s`background:var(--strip);color:var(--border);display:flex;align-items:center;gap:16px;padding:8px 18px;font-size:13px;flex-wrap:wrap`}
    >
      <span
        style={s`font-size:13px;letter-spacing:.16em;color:var(--strip-accent);font-weight:600`}
      >
        ARKA
      </span>
      <span
        style={s`font-size:11px;letter-spacing:.1em;color:var(--strip-ink);text-transform:uppercase`}
      >
        prototype
      </span>
      <span style={s`width:1px;height:14px;background:var(--strip-bd)`} />
      <span style={s`font-size:13px;color:var(--strip-ink)`}>{metaView}</span>
      <span style={s`font-size:13px;color:var(--strip-ink)`}>state:</span>
      <span style={s`font-size:13px;color:var(--strip-warn);font-weight:600`}>
        {metaState}
      </span>
      <span style={s`width:1px;height:14px;background:var(--strip-bd)`} />
      <span style={s`font-size:13px;color:var(--strip-ink)`}>source:</span>
      <span
        style={s`font-size:13px;font-weight:600;color:${
          provenanceFor(app.workflow)?.source === "graph"
            ? "var(--strip-accent)"
            : "var(--strip-warn)"
        }`}
      >
        {provenanceFor(app.workflow)?.source ?? "unavailable"}
      </span>
      <div style={s`margin-left:auto;display:flex;align-items:center;gap:14px`}>
        {app.view === "surface" && (
          <>
            <span style={s`display:flex;align-items:center;gap:7px`}>
              <span
                style={s`font-size:11px;letter-spacing:.08em;color:var(--strip-ink);text-transform:uppercase`}
              >
                demo
              </span>
              <button onClick={app.demoSelected} style={DEMO_BTN}>
                selected
              </button>
              <button onClick={app.demoPromoted} style={DEMO_BTN}>
                promoted
              </button>
              <button onClick={app.demoAct} style={DEMO_BTN}>
                act
              </button>
              <button onClick={app.onDemoSteady} style={DEMO_BTN}>
                steady
              </button>
              <button onClick={app.onDemoEmpty} style={DEMO_BTN}>
                empty
              </button>
            </span>
            <span style={s`width:1px;height:14px;background:var(--strip-bd)`} />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Why a screen is empty.
 *
 * This is the one piece of provenance that is NOT annotation-only. With the
 * sample data gone, an unmodelled workflow renders an empty frame, and an empty
 * frame with no explanation is indistinguishable from a broken one. So this
 * says which of the two it is, in the model's own words. When the graph
 * answered there is nothing to explain and no bar appears.
 */
function ProvenanceNotice() {
  const app = useApp();
  const provenance = provenanceFor(app.workflow);
  if (!provenance || provenance.source !== "unavailable") return null;

  return (
    <div
      style={s`background:var(--caution-bg);border-bottom:1px solid var(--caution-bd);color:var(--ink-2);display:flex;align-items:center;gap:9px;padding:7px 22px;font-size:12px;flex-shrink:0`}
    >
      <span
        style={s`width:6px;height:6px;border-radius:50%;background:var(--caution);flex-shrink:0`}
      />
      <span style={s`font-weight:600;color:var(--ink)`}>Nothing to show</span>
      <span>{provenance.note ?? "no source answered for this workflow"}</span>
    </div>
  );
}

function ProductChrome({ user }: { user: SessionUser }) {
  const app = useApp();
  const initial = (user.name || user.email || "?").charAt(0).toUpperCase();
  const acctBg = app.accountMenu ? "var(--accent)" : "var(--ink)";
  const acctBd = app.accountMenu ? "var(--accent)" : "var(--ink)";
  const acctFg = "var(--surface)";
  const acctRing = app.accountMenu
    ? "0 0 0 3px var(--accent-bg)"
    : "var(--shadow-sm)";

  return (
    <div
      style={s`background:var(--sunk);border-bottom:1px solid var(--border);display:flex;align-items:center;gap:20px;padding:0 22px;height:54px;flex-shrink:0`}
    >
      <div style={s`display:flex;align-items:center;gap:9px`}>
        <div
          style={s`width:22px;height:22px;border-radius:6px;background:var(--ink);display:flex;align-items:center;justify-content:center;color:var(--surface);font-weight:800;font-size:13px;letter-spacing:-.02em`}
        >
          A
        </div>
        <span style={s`font-weight:700;font-size:14px;letter-spacing:-.01em`}>
          Arka
        </span>
      </div>
      {/* The ⌘K jump-to bar was disabled in the prototype (sc-if false) — it
          returns when entities resolve across the map. */}
      <button
        onClick={app.onToggleAssistant}
        title="Ask Arka"
        style={s`margin-left:auto;width:34px;height:34px;border-radius:9px;background:${app.assistantOpen ? "var(--surface)" : "transparent"};border:1px solid ${app.assistantOpen ? "var(--accent-bd)" : "var(--border)"};color:var(--ink-2);display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:16px`}
      >
        💬
      </button>
      <div style={s`position:relative`}>
        {app.accountMenu && (
          <>
            <div
              style={s`position:fixed;inset:0;z-index:55`}
              onClick={() => app.onToggleAccount()}
            />
            <div
              onClick={app.stop}
              style={s`position:absolute;right:0;top:40px;width:220px;background:var(--surface);border:1px solid var(--border);border-radius:12px;box-shadow:var(--shadow-lg);padding:6px;z-index:60`}
            >
              <div style={s`padding:8px 10px 6px`}>
                <div style={s`font-weight:700;font-size:13px;color:var(--ink)`}>
                  {user.name}
                </div>
                <div
                  style={s`font-size:13px;color:var(--ink-2);margin-top:2px;overflow-wrap:anywhere`}
                >
                  {user.email}
                </div>
              </div>
              <div
                style={s`height:1px;background:var(--border-2);margin:4px 2px`}
              />
              {/* With auth off there is no session to end, and signing out
                  would land on a /login that has no project behind it. Say so
                  instead of offering a button that strands you. */}
              {DEV_AUTH_BYPASS ? (
                <div
                  style={s`padding:8px 10px;font-size:13px;color:var(--ink-2);line-height:1.4`}
                >
                  Auth is off for local development — this is a stub session.
                </div>
              ) : (
                /* POST so no prefetch or stray GET can sign someone out. */
                <form action="/auth/signout" method="post">
                  <button
                    type="submit"
                    className="hov-row"
                    style={s`width:100%;display:flex;align-items:center;gap:9px;background:none;border:none;border-radius:8px;padding:8px 10px;font-size:13px;font-weight:600;color:var(--ink);cursor:pointer;text-align:left`}
                  >
                    <span style={s`font-size:14px;color:var(--ink-2)`}>⏻</span>
                    Sign out
                  </button>
                </form>
              )}
            </div>
          </>
        )}
        {/* The avatar was a pale grey disc on a pale grey header — present, but
            it read as a gap rather than as you. It now carries the same ink
            fill as the brand mark at the other end of the bar, so both ends of
            the chrome are legible at a glance. */}
        <div
          onClick={(e) => app.onToggleAccount(e)}
          title={user.email}
          style={s`width:30px;height:30px;border-radius:50%;background:${acctBg};border:1px solid ${acctBd};color:${acctFg};font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center;cursor:pointer;overflow:hidden;background-size:cover;background-position:center;background-image:${user.avatarUrl ? `url(${user.avatarUrl})` : "none"};box-shadow:${acctRing}`}
        >
          {user.avatarUrl ? "" : initial}
        </div>
      </div>
    </div>
  );
}

function Rail() {
  const app = useApp();
  // No brand mark here — the global header directly above already carries it.
  // This is an action rail, not a workspace switcher.
  //
  // ＋ new is magenta, not accent blue: the design file reserves that hue for
  // making something, and it is the one button on the rail that creates rather
  // than navigates.

  return (
    <div
      style={s`width:62px;flex-shrink:0;background:var(--surface-2);border-right:1px solid var(--border);display:flex;flex-direction:column;align-items:center;padding:14px 0;gap:8px;z-index:20`}
    >
      <button
        onClick={app.onToggleNewPicker}
        title="New thread"
        style={s`width:42px;height:42px;border-radius:12px;background:var(--make);color:var(--surface);border:none;display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;line-height:1;gap:2px;animation:${app.surfaceGuide ? "guidePulse 1.9s ease-out infinite" : "none"}`}
      >
        <span style={s`font-size:19px`}>＋</span>
        <span style={s`font-size:11px;letter-spacing:.02em`}>new</span>
      </button>
      <button
        onClick={app.onToggleViews}
        title="Your threads"
        style={s`width:42px;height:42px;border-radius:12px;background:${app.viewsOpen ? "var(--surface)" : "transparent"};border:1px solid ${app.viewsOpen ? "var(--accent-bd)" : "transparent"};color:var(--ink-2);display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;line-height:1;gap:2px`}
      >
        <span style={s`font-size:19px`}>▤</span>
      </button>
    </div>
  );
}

function SavedThreads() {
  const app = useApp();
  const { groups, threadsEmpty } = deriveSavedGroups(
    app.builtThreads,
    app.demoEmpty,
    app.firstRun,
  );

  return (
    <div
      style={s`width:240px;flex-shrink:0;background:var(--sunk);border-right:1px solid var(--border);padding:16px 14px;overflow:auto;z-index:15`}
    >
      <div style={s`font-weight:700;font-size:14px;letter-spacing:-.01em`}>
        Your threads
      </div>
      <div
        style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);margin:3px 0 14px`}
      >
        saved &amp; persistent · any time
      </div>
      {threadsEmpty && (
        <div
          style={s`margin-top:6px;border:1px dashed var(--border-3);border-radius:12px;background:var(--surface);padding:20px 15px;text-align:center`}
        >
          <div
            style={s`width:34px;height:34px;border-radius:9px;background:var(--make-bg);border:1px solid var(--make-bd);display:flex;align-items:center;justify-content:center;margin:0 auto 11px;color:var(--make);font-size:17px`}
          >
            ▤
          </div>
          <div
            style={s`font-size:13px;font-weight:700;color:var(--ink);margin-bottom:4px`}
          >
            No threads yet
          </div>
          <div
            style={s`font-size:13px;color:var(--ink-2);line-height:1.5;margin-bottom:13px`}
          >
            Threads you build are kept here — a click away, any time.
          </div>
          <button
            onClick={app.onToggleNewPicker}
            style={s`display:inline-flex;align-items:center;gap:7px;background:var(--make);color:var(--surface);border:none;border-radius:9px;padding:8px 14px;font-weight:600;font-size:13px;cursor:pointer`}
          >
            ＋ New thread
          </button>
        </div>
      )}
      {groups.map((g) => (
        <div key={g.ws} style={s`margin-bottom:14px`}>
          <div
            style={s`display:flex;align-items:center;gap:6px;margin-bottom:7px`}
          >
            <span
              style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-3)`}
            >
              {g.ws}
            </span>
            {g.here && (
              <span
                style={s`font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--pos);background:var(--pos-bg);border:1px solid var(--pos-bd);border-radius:6px;padding:0 5px`}
              >
                here
              </span>
            )}
          </div>
          {g.items.map((v, i) => (
            <div
              key={`${v.title}-${i}`}
              style={s`display:flex;align-items:center;gap:9px;background:var(--surface);border:1px solid ${v.bd};border-radius:9px;padding:8px 9px;margin-bottom:6px;box-shadow:${v.shadow}`}
            >
              <div
                style={s`position:relative;flex-shrink:0;width:26px;height:26px;border-radius:7px;background:var(--canvas);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;color:var(--ink-2)`}
              >
                <ThreadIcon type={v.iconType} />
                {v.updated && (
                  <span
                    style={s`position:absolute;top:-3px;right:-3px;width:8px;height:8px;border-radius:50%;background:var(--accent);border:1.5px solid var(--sunk)`}
                  />
                )}
              </div>
              <div style={s`flex:1;min-width:0`}>
                <div
                  style={s`font-weight:600;font-size:13px;line-height:1.2;color:var(--ink)`}
                >
                  {v.title}
                </div>
                <div style={s`font-size:13px;color:${v.metaFg};margin-top:2px`}>
                  · {v.meta}
                </div>
              </div>
              <button
                onClick={() => app.onRunView(v.kind, v.wf)}
                style={s`flex-shrink:0;font-size:13px;font-weight:600;color:var(--accent);border:1px solid var(--accent-bd);background:var(--accent-bg);border-radius:6px;padding:3px 9px;cursor:pointer`}
              >
                run
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function NewThreadPicker() {
  const app = useApp();
  const groups = deriveThreadTypes();
  const wf = deriveWorkflowChrome(app.workflow);

  return (
    <div
      style={s`position:fixed;inset:0;z-index:48`}
      onClick={app.onToggleNewPicker}
    >
      <div
        onClick={app.stop}
        style={s`position:absolute;left:74px;top:150px;width:272px;background:var(--surface);border:1px solid var(--border);border-radius:13px;box-shadow:var(--shadow-panel);overflow:hidden;animation:panelIn .18s ease both`}
      >
        <div
          style={s`padding:12px 14px 9px;border-bottom:1px solid var(--border-2);background:var(--sunk)`}
        >
          <div style={s`font-weight:700;font-size:13px`}>New thread</div>
          <div
            style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-2);margin-top:2px`}
          >
            in {wf.name} · what this workflow affords
          </div>
        </div>
        <div style={s`padding:6px 8px 10px;max-height:60vh;overflow:auto`}>
          {groups.map((tg) => (
            <div key={tg.group}>
              <div
                style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-3);margin:9px 6px 4px`}
              >
                {tg.group}
              </div>
              {tg.items.map((ti) => (
                <button
                  key={ti.label}
                  className="hov-row"
                  onClick={() => app.onPickType(ti.kind, ti.label)}
                  style={s`display:flex;align-items:flex-start;justify-content:space-between;gap:8px;width:100%;text-align:left;background:none;border:none;border-radius:8px;padding:7px 8px;cursor:${ti.cursor}`}
                >
                  <span style={s`min-width:0`}>
                    <span
                      style={s`display:block;font-size:13px;font-weight:600;color:var(--ink)`}
                    >
                      {ti.label}
                    </span>
                    <span
                      style={s`display:block;font-size:13px;color:var(--ink-2);line-height:1.25;margin-top:1px`}
                    >
                      {ti.sub}
                    </span>
                  </span>
                  {ti.param && (
                    <span
                      style={s`flex-shrink:0;font-size:13px;color:var(--accent);border:1px solid var(--accent-bd);background:var(--accent-bg);border-radius:6px;padding:1px 5px;margin-top:2px`}
                    >
                      {ti.param}
                    </span>
                  )}
                  {ti.parked && (
                    <span
                      style={s`flex-shrink:0;font-size:13px;color:var(--ink-2);border:1px solid var(--border);border-radius:6px;padding:1px 5px;margin-top:2px`}
                    >
                      soon
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Toast() {
  const app = useApp();
  if (!app.toast) return null;
  return (
    <div
      style={s`position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:11px;background:var(--ink);color:var(--surface);border-radius:11px;padding:11px 16px;box-shadow:var(--shadow-panel);animation:sheetUp .25s ease both`}
    >
      <span
        style={s`width:18px;height:18px;border-radius:50%;background:var(--pos-dot);color:var(--surface);display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0`}
      >
        ✓
      </span>
      <span style={s`font-size:13px;font-weight:600`}>{app.toast}</span>
      <button
        onClick={app.onDismissToast}
        style={s`background:none;border:none;color:var(--border);font-size:14px;cursor:pointer;margin-left:4px`}
      >
        ×
      </button>
    </div>
  );
}

/**
 * The screen for the current view.
 *
 * The route is still what decides — `app.view` is read off the URL — but the
 * shell paints it rather than waiting for the route's own payload to arrive
 * from the server. All four screens are client components reading bundled data,
 * so a navigation has nothing to fetch and shouldn't feel like it does. The
 * page files under app/(app) exist to own the URLs.
 */
function Screen() {
  const app = useApp();
  if (app.view === "surface") return <Surface />;
  if (app.view === "review") return <ReviewThread />;
  if (app.view === "focus") return <FocusThread />;
  return <Atlas />;
}

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: ReactNode;
}) {
  const app = useApp();
  const annotations = useAnnotations();

  const showRail =
    app.view === "surface" || app.view === "review" || app.view === "focus";
  const viewsOpen = showRail && app.viewsOpen;

  return (
    <div
      style={s`min-height:100vh;display:flex;flex-direction:column;background:var(--canvas)`}
    >
      {annotations && <AnnotationStrip />}
      <ProductChrome user={user} />
      <ProvenanceNotice />

      <div style={s`flex:1;min-height:0;display:flex;overflow:hidden`}>
        {showRail && <Rail />}
        {viewsOpen && <SavedThreads />}
        <div
          id="arka-scroll"
          style={s`flex:1;min-width:0;min-height:0;overflow:auto`}
        >
          <Screen />
          {children}
        </div>
      </div>

      {app.newPickerOpen && showRail && <NewThreadPicker />}
      {app.selectedBlock && <DeepenPanel />}
      {app.plan && <PlanOverlay />}
      {app.assistantOpen && <AssistantPanel />}
      <Toast />
    </div>
  );
}
