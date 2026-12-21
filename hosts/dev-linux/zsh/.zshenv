# dev's `ai` (used by the zellij dev layout) runs pi inside the project's
# smolvm machine via the host-specific wrapper.
export AI_CLI="$HOME/.local/bin/ai-smolvm"

# The systemd user ssh-agent socket; smolvm forwards the agent from here.
export SSH_AUTH_SOCK="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/ssh-agent.socket"
