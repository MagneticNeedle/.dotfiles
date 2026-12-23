/**
 * Injects sandbox facts into the system prompt when pi runs inside a smolvm
 * machine. No-op on the host. Facts come from /proc/cmdline and /proc/meminfo
 * instead of asking the model to discover them.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync, readFileSync, statfsSync } from "node:fs";
import os from "node:os";

const SECTION = "smolvm_sandbox";
const SENTINEL = "/run/smolvm/init";

function parseCmdline(raw: string): Map<string, string> {
	const out = new Map<string, string>();
	// Launcher env args are quoted; HOME="..." style tokens appear as "KEY=VALUE".
	const re = /"([^"]*)"|(\S+)/g;
	for (const match of raw.matchAll(re)) {
		const token = match[1] ?? match[2] ?? "";
		const eq = token.indexOf("=");
		if (eq > 0) out.set(token.slice(0, eq), token.slice(eq + 1));
	}
	return out;
}

function parseMount(value: string): { tag: string; path: string; mode: string } | undefined {
	const first = value.indexOf(":");
	const last = value.lastIndexOf(":");
	if (first < 0 || last <= first) return undefined;
	return { tag: value.slice(0, first), path: value.slice(first + 1, last), mode: value.slice(last + 1) };
}

function memTotal(): string | undefined {
	try {
		const line = readFileSync("/proc/meminfo", "utf8")
			.split("\n")
			.find((l) => l.startsWith("MemTotal:"));
		if (!line) return undefined;
		const kb = Number(line.trim().split(/\s+/)[1]);
		return Number.isFinite(kb) ? `${(kb / 1024 / 1024).toFixed(1)} GiB` : undefined;
	} catch {
		return undefined;
	}
}

function diskSummary(path: string): string | undefined {
	try {
		const s = statfsSync(path);
		const total = s.blocks * s.bsize;
		const free = s.bavail * s.bsize;
		return `${(total / 2 ** 30).toFixed(1)} GiB total, ${(free / 2 ** 30).toFixed(1)} GiB free`;
	} catch {
		return undefined;
	}
}

function buildSection(): string | undefined {
	if (!existsSync(SENTINEL)) return undefined;

	let cmd: Map<string, string>;
	try {
		cmd = parseCmdline(readFileSync("/proc/cmdline", "utf8"));
	} catch {
		return undefined;
	}

	const name = cmd.get("SMOLVM_MACHINE_NAME") ?? os.hostname();
	const lines: string[] = [`Running inside smolvm machine "${name}" (VM sandbox, root in guest). Facts read at session start:`];

	const mounts: Array<{ tag: string; path: string; mode: string }> = [];
	for (const [key, value] of cmd) {
		if (!/^SMOLVM_MOUNT_\d+$/.test(key)) continue;
		const mount = parseMount(value);
		if (mount) mounts.push(mount);
	}
	mounts.sort((a, b) => a.path.localeCompare(b.path));

	const shared = mounts.filter((m) => m.mode === "rw");
	const readOnly = mounts.filter((m) => m.mode !== "rw");
	if (shared.length) {
		lines.push(
			`- Writable host-shared mounts (writes go straight to the host): ${shared
				.map((m) => `${m.path} (${m.tag})`)
				.join(", ")}`,
		);
	}
	if (readOnly.length) {
		lines.push(
			`- Read-only host mounts: ${readOnly.map((m) => `${m.path} (${m.mode})`).join(", ")}`,
		);
	}

	const netParts: string[] = [];
	const backend = cmd.get("SMOLVM_NETWORK_BACKEND");
	if (backend) netParts.push(backend);
	const ip = cmd.get("SMOLVM_NETWORK_GUEST_IP");
	if (ip) netParts.push(`ip ${ip}/${cmd.get("SMOLVM_NETWORK_PREFIX_LEN") ?? "?"}`);
	const gw = cmd.get("SMOLVM_NETWORK_GATEWAY");
	if (gw) netParts.push(`gateway ${gw}`);
	const dns = cmd.get("SMOLVM_NETWORK_DNS");
	if (dns) netParts.push(`dns ${dns}`);
	const mtu = cmd.get("SMOLVM_NETWORK_MTU");
	if (mtu) netParts.push(`mtu ${mtu}`);
	if (netParts.length) lines.push(`- Network: ${netParts.join(", ")}`);

	const features: string[] = [];
	const on = (key: string) => cmd.get(key) === "1";
	if (on("SMOLVM_SSH_AGENT")) features.push("SSH agent forwarded (keys stay on host)");
	if (on("SMOLVM_PORT_FORWARD")) features.push("port forwarding");
	if (on("SMOLVM_AUTO_PORTS")) features.push("auto ports");
	if (on("SMOLVM_GPU")) features.push("GPU");
	if (on("SMOLVM_CUDA_ZEROCOPY")) features.push("CUDA");
	if (on("SMOLVM_ROSETTA")) features.push("Rosetta");
	if (on("SMOLVM_FORKABLE")) features.push("branchable/forkable");
	if (existsSync("/var/run/docker.sock")) features.push("Docker socket at /var/run/docker.sock");
	if (features.length) lines.push(`- Features: ${features.join(", ")}`);

	const resources: string[] = [];
	const cpus = os.availableParallelism?.() ?? os.cpus().length;
	if (cpus) resources.push(`${cpus} vCPU`);
	const mem = memTotal();
	if (mem) resources.push(`${mem} RAM`);
	const disk = diskSummary("/");
	if (disk) resources.push(`root overlay ${disk}`);
	if (resources.length) lines.push(`- Resources: ${resources.join(", ")}`);

	const placeholders = Object.keys(process.env)
		.filter((key) => process.env[key]?.startsWith("SMOL_PLACEHOLDER_"))
		.sort();
	if (placeholders.length) {
		lines.push(
			`- Placeholder credentials: ${placeholders.join(", ")} (values are fake; real values stay on the host and are injected only for allowlisted hosts)`,
		);
	}

	const branch = ["SMOLVM_BRANCH_NAME", "SMOLVM_BRANCH_INDEX", "SMOLVM_BRANCH_BATCH_ID", "SMOLVM_BRANCH_BATCH_SIZE"]
		.filter((key) => process.env[key])
		.map((key) => `${key}=${process.env[key]}`);
	if (branch.length) lines.push(`- Branch: ${branch.join(", ")}`);

	lines.push(
		"- The virtiofs mount targets above are the shared host paths; do not assume others. Everything else is machine-local (survives stop/start, lost on recreate).",
		"- Never print or commit credentials; values starting SMOL_PLACEHOLDER_ are fake.",
		"- Network egress is allowlisted fail-closed. Failed fetches may be the sandbox, not a bug; you cannot widen it from inside. Ask the user to edit .smolvm/config.toml on the host.",
		"- Do not modify /run/smolvm or /run/smol/credentials.",
	);

	return lines.join("\n");
}

export default function (pi: ExtensionAPI) {
	let section: string | undefined;

	pi.on("session_start", () => {
		section = buildSection();
	});

	pi.on("before_agent_start", (event) => {
		if (section) event.systemPromptOptions.sections[SECTION] = section;
		else delete event.systemPromptOptions.sections[SECTION];
	});
}
