/**
 * One-line bottom bar (path • session — usage stats — model) plus a pinned
 * widget above the editor that only shows what other extensions put in the
 * status bar.
 *
 * The footer is replaced, so Pi's footer data (git branch, session name,
 * extension statuses) is rendered here instead.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
	ReadonlyFooterDataProvider,
	Theme,
	ThemeColor,
} from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { isAbsolute, relative, resolve, sep } from "node:path";

const MIN_GAP = 2;

type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; cost: { total: number } };
type Totals = { input: number; output: number; cacheRead: number; cacheWrite: number; cost: number };

/** Refresh on every session start so the bars follow session switches. */
let activeCtx: ExtensionContext | undefined;

/** Extension statuses only arrive through the footer provider, so the widget reuses it. */
let activeFooterData: ReadonlyFooterDataProvider | undefined;

/** Usage totals scan the whole session, so reuse them until the leaf moves. */
let statsCache: { key: string; totals: Totals; cacheHitRate: number | undefined } | undefined;

function formatTokens(count: number): string {
	if (count < 1000) return String(count);
	if (count < 10_000) return `${(count / 1000).toFixed(1)}k`;
	if (count < 1_000_000) return `${Math.round(count / 1000)}k`;
	if (count < 10_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
	return `${Math.round(count / 1_000_000)}M`;
}

function formatCwd(cwd: string): string {
	const home = process.env.HOME ?? process.env.USERPROFILE;
	if (!home) return cwd;
	const rel = relative(resolve(home), resolve(cwd));
	const insideHome = rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
	if (!insideHome) return cwd;
	return rel === "" ? "~" : `~${sep}${rel}`;
}

function collectTotals(context: ExtensionContext): { totals: Totals; cacheHitRate: number | undefined } {
	const key = `${context.sessionManager.getSessionId()}:${context.sessionManager.getLeafId() ?? ""}`;
	if (statsCache?.key === key) return statsCache;

	const totals: Totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };
	let cacheHitRate: number | undefined;

	for (const entry of context.sessionManager.getEntries()) {
		let usage: Usage | undefined;
		if (entry.type === "usage") {
			usage = entry.usage;
		} else if (entry.type === "message") {
			const message = entry.message;
			if (message.role === "assistant") {
				usage = message.usage;
				const prompt = usage.input + usage.cacheRead + usage.cacheWrite;
				cacheHitRate = prompt > 0 ? (usage.cacheRead / prompt) * 100 : undefined;
			} else if (message.role === "toolResult") {
				usage = message.usage;
			}
		} else if (entry.type === "branch_summary" || entry.type === "compaction") {
			usage = entry.usage;
		}
		if (!usage) continue;

		totals.input += usage.input;
		totals.output += usage.output;
		totals.cacheRead += usage.cacheRead;
		totals.cacheWrite += usage.cacheWrite;
		totals.cost += usage.cost.total;
	}

	statsCache = { key, totals, cacheHitRate };
	return statsCache;
}

function statsText(context: ExtensionContext, theme: Theme): string {
	const { totals, cacheHitRate } = collectTotals(context);
	const parts: string[] = [];
	const dim = (text: string) => theme.fg("dim", text);

	if (totals.input) parts.push(dim(`↑${formatTokens(totals.input)}`));
	if (totals.output) parts.push(dim(`↓${formatTokens(totals.output)}`));
	if (totals.cacheRead) parts.push(dim(`R${formatTokens(totals.cacheRead)}`));
	if (totals.cacheWrite) parts.push(dim(`W${formatTokens(totals.cacheWrite)}`));
	if (cacheHitRate !== undefined) {
		parts.push(theme.fg(cacheHitRate >= 80 ? "success" : "dim", `CH${cacheHitRate.toFixed(1)}%`));
	}
	if (totals.cost) parts.push(dim(`$${totals.cost.toFixed(3)}`));

	const usage = context.getContextUsage();
	const contextWindow = usage?.contextWindow ?? context.model?.contextWindow ?? 0;
	const percent = usage?.percent ?? null;
	const percentText = percent === null ? `?/${formatTokens(contextWindow)}` : `${percent.toFixed(1)}%/${formatTokens(contextWindow)}`;
	const percentColor = percent !== null && percent > 90 ? "error" : percent !== null && percent > 70 ? "warning" : "dim";
	parts.push(theme.fg(percentColor, percentText));

	return parts.join(" ");
}

/** Every thinking level has its own theme token: thinkingOff, thinkingLow, thinkingXhigh… */
function thinkingToken(level: NonNullable<ExtensionContext["thinkingLevel"]>): ThemeColor {
	return `thinking${level.charAt(0).toUpperCase()}${level.slice(1)}` as ThemeColor;
}

/** Model and thinking level share the right column of the bottom bar. */
function modelText(context: ExtensionContext, theme: Theme): string {
	const model = context.model;
	if (!model) return theme.fg("muted", "no-model");

	const name = theme.fg("muted", model.id);
	if (!model.reasoning) return name;

	const level = context.thinkingLevel ?? "off";
	return `${name}${theme.fg("dim", " • ")}${theme.fg(thinkingToken(level), level)}`;
}

function locationText(context: ExtensionContext, footerData: ReadonlyFooterDataProvider, theme: Theme): string {
	const parts = [theme.fg("dim", formatCwd(context.sessionManager.getCwd()))];

	const branch = footerData.getGitBranch();
	if (branch) parts.push(theme.fg("accent", `(${branch})`));

	const sessionName = context.sessionManager.getSessionName();
	if (sessionName) parts.push(theme.fg("dim", `• ${sessionName}`));

	return parts.join(" ");
}

/** Left column, right column pushed to the edge; the left one wins when space is tight. */
function twoColumn(left: string, right: string, width: number): string {
	const leftWidth = visibleWidth(left);
	const roomForRight = width - leftWidth - MIN_GAP;
	if (visibleWidth(right) <= roomForRight) {
		return left + " ".repeat(width - leftWidth - visibleWidth(right)) + right;
	}
	const truncated = truncateToWidth(right, Math.max(0, roomForRight), "");
	if (!truncated) return truncateToWidth(left, width);
	return left + " ".repeat(Math.max(0, width - leftWidth - visibleWidth(truncated))) + truncated;
}

/** Statuses other extensions set with ctx.ui.setStatus(). */
function extensionStatusLine(footerData: ReadonlyFooterDataProvider, width: number, theme: Theme): string {
	const text = [...footerData.getExtensionStatuses().entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([, value]) => value.replace(/[\r\n\t]+/g, " ").replace(/ +/g, " ").trim())
		.join(" ");
	return truncateToWidth(text, width, theme.fg("dim", "..."));
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", (_event, ctx) => {
		activeCtx = ctx;
		if (ctx.mode !== "tui") return;

		ctx.ui.setFooter((tui, theme, footerData) => {
			activeFooterData = footerData;
			const unsubscribe = footerData.onBranchChange(() => tui.requestRender());
			return {
				dispose: unsubscribe,
				invalidate() {},
				render(width: number): string[] {
					if (!activeCtx) return [];
					const left = locationText(activeCtx, footerData, theme) + "  " + statsText(activeCtx, theme);
					return [twoColumn(left, modelText(activeCtx, theme), width)];
				},
			};
		});

		ctx.ui.setHeader(undefined);
		ctx.ui.setWidget(
			"status-bar",
			(_tui, theme) => ({
				render(width: number): string[] {
					if (!activeFooterData || activeFooterData.getExtensionStatuses().size === 0) return [];
					return [extensionStatusLine(activeFooterData, width, theme)];
				},
				invalidate() {},
			}),
			{ placement: "aboveEditor" },
		);
	});
}
