#!/usr/bin/env bash
# ==========================================================================
# GitHub Pages Deployment Script for Premium AI Workflow Documentation Portal
# ==========================================================================
set -e

WORKSPACE_DIR="${PROJECT_DIR:-$(cd "$(dirname "$0")" && pwd)}"
cd "$WORKSPACE_DIR"

echo "=== Initializing Git Repository ==="
if [ ! -d ".git" ]; then
    git init -b main
    echo "Local Git repository initialized on branch 'main'."
else
    echo "Git repository already initialized."
fi

# Set baseline configurations if not set
if [ -z "$(git config user.name)" ]; then
    git config user.name "AI Research Analyst"
fi
if [ -z "$(git config user.email)" ]; then
    git config user.email "analyst@local"
fi

echo "=== Staging and Committing Workspace Files ==="
git add .
if git diff-index --quiet HEAD --; then
    echo "No modifications to commit."
else
    git commit -m "feat: update descriptive tool docs and premium HTML portal"
    echo "Committed changes successfully."
fi

# Ensure remote is associated
CURRENT_REMOTE=$(git remote get-url origin 2>/dev/null || true)
if [ -z "$CURRENT_REMOTE" ]; then
    echo ""
    echo "--------------------------------------------------------"
    echo "NO REMOTE ORIGIN DETECTED."
    echo "To push to GitHub, we need a remote repository URL."
    echo "Example: https://github.com/your-username/your-repo.git"
    echo "--------------------------------------------------------"
    read -p "Enter GitHub Remote Repository URL: " REMOTE_URL
    if [ -n "$REMOTE_URL" ]; then
        git remote add origin "$REMOTE_URL"
        echo "Remote 'origin' set to: $REMOTE_URL"
    else
        echo "No remote URL provided. Exiting deployment."
        exit 1
    fi
else
    echo "Using existing remote 'origin': $CURRENT_REMOTE"
fi

echo "=== Pushing Workspace to main branch ==="
# Attempt push to main
git push -u origin main || {
    echo "WARNING: Push to 'main' failed. Check your network or credentials/auth tokens."
    exit 1
}

echo "=== Deploying html-research folder to gh-pages ==="
# Deploy only the html-research folder to GitHub Pages branch
git subtree push --prefix html-research origin gh-pages

echo ""
echo "=========================================================="
echo "🎉 DEPLOYMENT COMPLETE!"
echo "Your documentation website will be active shortly at:"
echo "https://$(git config user.name).github.io/$(basename "$(git rev-parse --show-toplevel)")/"
echo "=========================================================="
