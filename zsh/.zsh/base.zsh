# Shared zsh config for every host, stowed as ~/.zsh/base.zsh.
# A host's .zshrc sets its overrides (ZSH_THEME, plugins, HISTFILE) first,
# sources this file, then adds host-specific aliases/paths after it.

export LANG=en_US.UTF-8

# oh-my-zsh -- hosts pick a theme/plugins by setting these before sourcing.
# The default theme ships in this package as .oh-my-zsh/custom/edvardm-custom.zsh-theme.
export ZSH="$HOME/.oh-my-zsh"
: "${ZSH_THEME:=edvardm-custom}"
(( ${+plugins} )) || plugins=(git vi-mode)
HYPHEN_INSENSITIVE="true"
COMPLETION_WAITING_DOTS="true"
zstyle ':omz:update' mode reminder  # just remind me to update when it's time
zstyle ':completion:*' rehash true
if [[ -f "$ZSH/oh-my-zsh.sh" ]]; then
  source "$ZSH/oh-my-zsh.sh"
else
  autoload -Uz compinit && compinit
fi

# Match the zellij `ssh:` session marker: mark shells started over SSH.
[[ -n "$SSH_CONNECTION" ]] && PROMPT="%{$fg_bold[red]%}ssh%{$reset_color%} $PROMPT"

# Zellij names new tabs from the terminal title; omz sets it to user@host:~/path,
# so use just the current dir instead.
DISABLE_AUTO_TITLE=true
function _short_term_title { print -Pn "\e]2;%1~\a" }
autoload -Uz add-zsh-hook
add-zsh-hook precmd _short_term_title

bindkey -v
bindkey '^R' history-incremental-pattern-search-backward
bindkey '^S' history-incremental-pattern-search-forward

alias ls="ls -A --color=auto"
alias ll="ls -lA --color=auto"
