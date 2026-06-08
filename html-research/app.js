// ==========================================================================
// Document Registry Definitions
// ==========================================================================
const DOCS = [
    { id: "executive_summary", file: "executive_summary.md", title: "Executive Summary" },
    { id: "repo_navigation", file: "repo_navigation.md", title: "Repository Navigation" },
    { id: "diff_editing", file: "diff_editing.md", title: "Diff-Driven Editing" },
    { id: "command_compression", file: "command_compression.md", title: "Command Compression" },
    { id: "session_compaction", file: "session_compaction.md", title: "Session Compaction" },
    { id: "evaluation", file: "evaluation.md", title: "Evaluation & Benchmarks" },
    { id: "architecture_and_roadmap", file: "architecture_and_roadmap.md", title: "Architecture & Roadmap" }
];

let activeDocIndex = 0;

// ==========================================================================
// App Initialization
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
    initNavigation();
    initTheme();
    initRouter();
    initSearch();
    initScrollTracker();
    initMobileMenu();
});

// ==========================================================================
// Navigation & Sidebar List Rendering
// ==========================================================================
function initNavigation() {
    const listContainer = document.getElementById("doc-list");
    listContainer.innerHTML = "";

    DOCS.forEach((doc, index) => {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = `#${doc.id}`;
        a.className = "nav-link";
        a.textContent = doc.title;
        a.id = `nav-link-${doc.id}`;
        
        a.addEventListener("click", () => {
            // Close mobile menu on navigate
            document.body.classList.remove("nav-open");
        });

        li.appendChild(a);
        listContainer.appendChild(li);
    });

    // Hook Next/Prev controls
    document.getElementById("prev-btn").addEventListener("click", navigatePrev);
    document.getElementById("next-btn").addEventListener("click", navigateNext);
}

// ==========================================================================
// Routing Logic (Hash-Based)
// ==========================================================================
function initRouter() {
    window.addEventListener("hashchange", handleRouting);
    handleRouting(); // Call once on load
}

function handleRouting() {
    const hash = window.location.hash.substring(1);
    let targetDoc = DOCS.find(d => d.id === hash);
    
    if (!targetDoc) {
        // Fallback to first document
        targetDoc = DOCS[0];
        window.location.hash = `#${targetDoc.id}`;
        return;
    }

    activeDocIndex = DOCS.indexOf(targetDoc);
    
    // Update active class on links
    document.querySelectorAll(".nav-link").forEach(link => {
        link.classList.remove("active");
    });
    const activeLink = document.getElementById(`nav-link-${targetDoc.id}`);
    if (activeLink) activeLink.classList.add("active");

    // Load content
    loadMarkdownDocument(targetDoc);
    updateControlsState();
}

function updateControlsState() {
    const prevBtn = document.getElementById("prev-btn");
    const nextBtn = document.getElementById("next-btn");

    if (activeDocIndex === 0) {
        prevBtn.style.visibility = "hidden";
    } else {
        prevBtn.style.visibility = "visible";
    }

    if (activeDocIndex === DOCS.length - 1) {
        nextBtn.style.visibility = "hidden";
    } else {
        nextBtn.style.visibility = "visible";
    }
}

function navigatePrev() {
    if (activeDocIndex > 0) {
        window.location.hash = `#${DOCS[activeDocIndex - 1].id}`;
    }
}

function navigateNext() {
    if (activeDocIndex < DOCS.length - 1) {
        window.location.hash = `#${DOCS[activeDocIndex + 1].id}`;
    }
}

// ==========================================================================
// Dynamic Markdown Fetcher & Parser
// ==========================================================================
async function loadMarkdownDocument(doc) {
    const container = document.getElementById("markdown-content");
    
    // Inject loading loader
    container.innerHTML = `
        <div class="loader-container">
            <div class="spinner"></div>
            <p>Fetching ${doc.title}...</p>
        </div>
    `;

    try {
        const response = await fetch(`research/${doc.file}`);
        if (!response.ok) {
            throw new Error(`Failed to fetch file: ${doc.file}`);
        }
        const markdown = await response.text();
        
        // Parse markdown using marked
        const parsedHTML = marked.parse(markdown);
        container.innerHTML = parsedHTML;

        // Calculate Reading Time
        calculateReadTime(markdown);

        // Customize Code Blocks with Copy Buttons & Language Headers
        formatCodeBlocks(container);

        // Re-trigger syntax highlighting via Prism
        Prism.highlightAll();

        // Scroll back to top
        window.scrollTo({ top: 0, behavior: "smooth" });

    } catch (error) {
        container.innerHTML = `
            <div class="error-container" style="text-align: center; padding: 3rem 1rem; color: #ef4444;">
                <h3>⚠️ Error Loading Document</h3>
                <p style="margin-top: 1rem; color: var(--text-secondary);">${error.message}</p>
                <button onclick="window.location.reload();" class="nav-btn" style="margin-top: 1.5rem;">Retry Load</button>
            </div>
        `;
    }
}

// Calculate approximate read time
function calculateReadTime(text) {
    const words = text.trim().split(/\s+/).length;
    const minutes = Math.ceil(words / 200); // 200 WPM baseline
    document.getElementById("read-time").textContent = `⏱️ ${minutes} min read`;
}

// ==========================================================================
// Code Block Wrapping and Copy Buttons
// ==========================================================================
function formatCodeBlocks(container) {
    const preBlocks = container.querySelectorAll("pre");
    
    preBlocks.forEach(pre => {
        const codeElement = pre.querySelector("code");
        if (!codeElement) return;

        // Extract class language
        let lang = "text";
        codeElement.classList.forEach(className => {
            if (className.startsWith("language-")) {
                lang = className.replace("language-", "");
            }
        });

        // Create container wrapper
        const wrapper = document.createElement("div");
        wrapper.className = "code-container";

        // Create header bar
        const header = document.createElement("div");
        header.className = "code-header";
        header.innerHTML = `
            <span class="code-lang">${lang}</span>
            <button class="copy-btn">Copy</button>
        `;

        // Assemble elements in tree
        pre.parentNode.insertBefore(wrapper, pre);
        wrapper.appendChild(header);
        wrapper.appendChild(pre);

        // Hook copy functionality
        const copyBtn = header.querySelector(".copy-btn");
        copyBtn.addEventListener("click", () => {
            navigator.clipboard.writeText(codeElement.textContent).then(() => {
                copyBtn.textContent = "Copied!";
                copyBtn.style.color = "var(--accent-color)";
                copyBtn.style.borderColor = "var(--accent-color)";
                setTimeout(() => {
                    copyBtn.textContent = "Copy";
                    copyBtn.style.color = "";
                    copyBtn.style.borderColor = "";
                }, 2000);
            }).catch(err => {
                console.error("Could not copy code: ", err);
                copyBtn.textContent = "Failed";
            });
        });
    });
}

// ==========================================================================
// Real-Time Search Filter
// ==========================================================================
function initSearch() {
    const searchInput = document.getElementById("search-input");
    
    searchInput.addEventListener("input", (e) => {
        const query = e.target.value.toLowerCase().trim();

        DOCS.forEach(doc => {
            const linkElement = document.getElementById(`nav-link-${doc.id}`);
            if (!linkElement) return;

            const isMatch = doc.title.toLowerCase().includes(query);
            const parentLi = linkElement.parentNode;
            
            if (isMatch) {
                parentLi.style.display = "block";
            } else {
                parentLi.style.display = "none";
            }
        });
    });
}

// ==========================================================================
// Theme Toggler System
// ==========================================================================
function initTheme() {
    const toggleBtn = document.getElementById("theme-toggle");
    let savedTheme = localStorage.getItem("doc-theme") || "theme-space";
    
    applyTheme(savedTheme);

    toggleBtn.addEventListener("click", () => {
        const currentTheme = document.body.classList.contains("theme-space") ? "theme-space" : "theme-cyberpunk";
        const newTheme = currentTheme === "theme-space" ? "theme-cyberpunk" : "theme-space";
        applyTheme(newTheme);
    });
}

function applyTheme(themeName) {
    const toggleBtn = document.getElementById("theme-toggle");
    
    document.body.className = themeName;
    localStorage.setItem("doc-theme", themeName);
    
    if (themeName === "theme-space") {
        toggleBtn.textContent = "🌌 Deep Space";
    } else {
        toggleBtn.textContent = "🌸 Cyberpunk";
    }
}

// ==========================================================================
// Scroll Progress Tracker
// ==========================================================================
function initScrollTracker() {
    const progressBar = document.getElementById("progress-bar");
    
    window.addEventListener("scroll", () => {
        const winScroll = document.body.scrollTop || document.documentElement.scrollTop;
        const height = document.documentElement.scrollHeight - document.documentElement.clientHeight;
        const scrolled = height > 0 ? (winScroll / height) * 100 : 0;
        progressBar.style.width = scrolled + "%";
    });
}

// ==========================================================================
// Mobile Nav Menu Drawer Control
// ==========================================================================
function initMobileMenu() {
    const menuToggle = document.getElementById("menu-toggle");
    
    menuToggle.addEventListener("click", () => {
        document.body.classList.toggle("nav-open");
    });

    // Close menu when clicking main section content directly
    document.querySelector(".main-content").addEventListener("click", () => {
        document.body.classList.remove("nav-open");
    });
}
