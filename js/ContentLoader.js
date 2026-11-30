import { Parser } from './Parser.js';
import { Renderer } from './Renderer.js';
import { Timeline } from './Timeline.js';
import { Search } from './Search.js';

/**
 * Content Loader - Orchestrates data fetching and component coordination.
 */
export class ContentLoader {
    constructor() {
        this.content = {};
        this.parser = new Parser();
        this.renderer = new Renderer(this.parser);
        this.timeline = new Timeline(this.parser, this.renderer);
        this.search = new Search(this.parser, this.renderer);
    }

    /**
     * Entry point: Fetches general, professional, and personal content concurrently.
     */
    async load() {
        try {
            const files = [
                'docs/general.md',
                'docs/professional_content/about.md',
                'docs/professional_content/experience.md',
                'docs/professional_content/projects.md',
                'docs/professional_content/publications.md',
                'docs/professional_content/education.md',
                'docs/professional_content/skills.md',
                'docs/professional_content/service.md',
                'docs/professional_content/volunteer.md',
                'docs/professional_content/interests.md',
                'docs/professional_content/credentials.md',
                'docs/personal_content/picks_and_plugs.md',
                'docs/personal_content/personal_projects.md',
                'docs/personal_content/threads.md'
            ];
            const texts = await Promise.all(
                files.map(f => fetch(`${f}?v=3.9`).then(res => res.text()))
            );

            // Each file merges into the same content object.
            this.content = texts.reduce((content, text) => this.parser.parseContent(text, content), {});

            this.search.collectSearchableItems(this.content);
            this.search.renderTagRow();
            this.populatePage();
            
            // Check if we should perform an initial search
            this.handleSearchFromHash();
        } catch (error) {
            console.error('Error loading resume content:', error);
        }
    }

    /**
     * Injects the parsed content into the DOM.
     */
    populatePage() {
        const c = this.content;
        this.renderer.renderProfile(c.profile);
        this.renderer.renderContact(c.contact);
        this.renderer.renderAbout(c.about);
        
        // Professional Core
        this.renderer.renderSection(c.experience, '#experience-container', this.renderer.createExperienceCard);
        this.renderer.renderEducation(c.education);
        this.timeline.buildTimeline(c);
        
        // Sorting and rendering Projects
        const projects = c.projects || [];
        projects.sort((a, b) => this.parser.parseDateRange(b.dates).end - this.parser.parseDateRange(a.dates).end);
        this.renderer.renderSection(projects, '#projects-container', this.renderer.createProjectCard);
        
        this.renderer.renderSection(c.publications, '#publications-container', this.renderer.createPublicationCard);

        this.renderer.renderSkills(c.skills);

        // Professional Extensions
        this.renderer.renderSection(c.service, '#service-container', this.renderer.createExperienceCard);
        this.renderer.renderSection(c.volunteer, '#volunteer-container', this.renderer.createExperienceCard);
        this.renderer.renderSection(c.interests, '#interests-container', this.renderer.createExperienceCard);

        this.buildProfessionalChips();

        // Unified Personal View
        this.populatePersonalUnified();
    }

    /**
     * Sticky chip bar over the Professional page: one chip per section that has content,
     * with a scroll-spy that lights the chip (and sidebar link) for the section being read.
     * Sidebar links and chips also show how many entries each section holds, e.g. "Experience (6)".
     */
    buildProfessionalChips() {
        const main = document.querySelector('.professional-main');
        if (!main) return;
        main.querySelector('.professional-chip-bar')?.remove();

        // How many entries a section holds; null for prose-only sections like About
        const countOf = (section) => {
            if (section.id === 'skills') return section.querySelectorAll('.skill-item').length || null;
            const container = section.querySelector('[id$="-container"]');
            return container ? container.children.length : null;
        };
        const sections = [...main.querySelectorAll(':scope > .section')].filter(section => {
            const count = countOf(section);
            const empty = count === 0 || (count === null && !section.textContent.replace(section.querySelector('.section-title')?.textContent || '', '').trim());
            section.classList.toggle('section-empty', empty);
            return !empty;
        });
        if (!sections.length) return;

        // Sidebar: "(n)" after each section link, and hide links to empty sections
        document.querySelectorAll('.nav-link.resume-nav[href^="#"]').forEach(link => {
            const section = document.getElementById(link.getAttribute('href').slice(1));
            if (!section) return;
            link.classList.toggle('nav-hidden', section.classList.contains('section-empty'));
            const count = countOf(section);
            let badge = link.querySelector('.nav-count');
            if (count === null) { badge?.remove(); return; }
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'nav-count';
                link.appendChild(badge);
            }
            badge.textContent = `(${count})`;
        });

        const bar = document.createElement('div');
        bar.className = 'card-tags picks-filter-bar professional-chip-bar';
        bar.setAttribute('role', 'navigation');
        bar.setAttribute('aria-label', 'Professional sections');
        main.prepend(bar);
        this.stickBelowHeader(bar, 'professional');

        let active = null;
        const setActive = (id) => {
            if (id === active) return;
            active = id;
            bar.querySelectorAll('.skill-tag').forEach(btn => {
                const on = btn.dataset.section === id;
                btn.classList.toggle('is-active', on);
                if (on) btn.setAttribute('aria-current', 'true');
                else btn.removeAttribute('aria-current');
            });
            document.querySelectorAll('.nav-link.resume-nav').forEach(link => {
                link.classList.toggle('active', link.getAttribute('href') === `#${id}`);
            });
            // Keep the lit chip in view when the bar scrolls sideways on phones
            const btn = bar.querySelector(`[data-section="${id}"]`);
            if (btn && bar.scrollWidth > bar.clientWidth) {
                bar.scrollTo({ left: btn.offsetLeft - (bar.clientWidth - btn.offsetWidth) / 2, behavior: 'smooth' });
            }
        };

        const jump = this.chipScrollSpy({
            name: 'professional',
            barHost: main,
            topKey: sections[0].id,
            isShown: () => main.offsetParent !== null,
            getSections: () => sections,
            keyOf: s => s.id,
            setActive
        });
        // Sidebar section links use this too, so they land just under the chip bar
        this.jumpToProfessional = jump;

        const titles = sections.map(s => s.querySelector('.section-title')?.textContent.trim() || s.id);
        const hues = this.renderer.tagHues(titles);
        sections.forEach((section, i) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'skill-tag tag-chip';
            btn.dataset.section = section.id;
            btn.textContent = titles[i].toUpperCase();
            btn.setAttribute('style', this.renderer.tagChipStyle(hues[i]));
            const count = countOf(section);
            if (count !== null) {
                const badge = document.createElement('span');
                badge.className = 'tag-count';
                badge.textContent = count;
                badge.setAttribute('aria-label', `${count} entries`);
                btn.appendChild(badge);
            }
            btn.onclick = () => jump(section.id);
            bar.appendChild(btn);
        });
        setActive(sections[0].id);
    }

    populatePersonalUnified() {
        const unifiedContainer = '#personal-unified-container';
        const containerEl = document.querySelector(unifiedContainer);
        if (!containerEl) return;
        
        containerEl.innerHTML = '';

        // Create Section 1 Wrapper (Sick Picks)
        const picksSection = document.createElement('div');
        picksSection.id = 'picks-section';
        picksSection.className = 'personal-sub-view';
        containerEl.appendChild(picksSection);

        // Create Section 2 Wrapper (Projects)
        const projectsSection = document.createElement('div');
        projectsSection.id = 'projects-section-personal';
        projectsSection.className = 'personal-sub-view';
        projectsSection.style.display = 'none';
        containerEl.appendChild(projectsSection);
        
        // --- SECTION 1: Sick Picks and Shameless Plugs ---
        const h1Container = document.createElement('div');
        h1Container.className = 'personal-section-header';

        const h1 = document.createElement('h3');
        h1.className = 'card-title';
        h1.style.margin = '0';
        h1.textContent = 'Sick Picks and Shameless Plugs';
        h1Container.appendChild(h1);
        picksSection.appendChild(h1Container);

        // Filter Logic for Library
        const libraryItems = [
            ...(this.content.resources || []).map(item => ({ ...item })),
            ...(this.content['reading list'] || []).map(item => ({ ...item, tags: item.tags ? `BOOK, ${item.tags}` : 'BOOK' }))
        ];

        // Collect Tags
        const rawTags = new Set();
        libraryItems.forEach(item => {
            if (item.tags) {
                item.tags.split(this.parser.TAG_SPLIT_REGEX).forEach(t => rawTags.add(t.trim()));
            }
        });

        // Custom Sort Logic for Personal Section
        const sortTags = (tags) => {
            const weights = { 
                'LIFE HACK': 1, 
                'BOOK': 2, 
                'PHOTOS': 3,
                'PODCAST': 4,
                'SELF-HELP': 5,
                'HUMOR': 6,
                'TECH': 10, 
                'DEV': 11 
            };
            return [...tags].sort((a, b) => {
                const aU = a.toUpperCase();
                const bU = b.toUpperCase();
                const aW = weights[aU] || 7;
                const bW = weights[bU] || 7;
                if (aW !== bW) return aW - bW;
                return aU.localeCompare(bU);
            });
        };

        const libraryTags = sortTags(rawTags);

        // Show how many picks each sidebar tag holds, e.g. "Dev (3)"
        document.querySelectorAll('.nav-sublink[data-pick-tag]').forEach(link => {
            const tag = link.dataset.pickTag;
            const count = libraryItems.filter(item => item.tags && item.tags.split(this.parser.TAG_SPLIT_REGEX).some(t => t.trim().toUpperCase() === tag)).length;
            let badge = link.querySelector('.nav-count');
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'nav-count';
                link.appendChild(badge);
            }
            badge.textContent = `(${count})`;
        });

        // Create Filter Bar
        const filterBar = document.createElement('div');
        filterBar.className = 'card-tags personal-filter-bar picks-filter-bar';
        picksSection.appendChild(filterBar);
        this.stickBelowHeader(filterBar);

        const libraryResultsContainer = document.createElement('div');
        libraryResultsContainer.className = 'personal-sub-view';
        picksSection.appendChild(libraryResultsContainer);

        // Every tag gets its own section; the chips jump to a section instead of filtering.
        const renderLibrary = () => {
            libraryResultsContainer.innerHTML = '';

            // Group by tag: a card with several tags shows up under each of them.
            const groups = {};
            libraryItems.forEach(item => {
                const itemTags = item.tags
                    ? [...new Set(item.tags.split(this.parser.TAG_SPLIT_REGEX).map(t => t.trim().toUpperCase()).filter(Boolean))]
                    : ['OTHER'];
                itemTags.forEach(tag => {
                    if (!groups[tag]) groups[tag] = [];
                    groups[tag].push(item);
                });
            });
            const usedIds = new Set();

            // Sort group names using the same logic
            const groupNames = sortTags(Object.keys(groups)).sort((a, b) => {
                const weights = { 
                    'LIFE HACK': 1, 
                    'BOOK': 2, 
                    'PHOTOS': 3, 
                    'PODCAST': 4,
                    'SELF-HELP': 5,
                    'HUMOR': 6,
                    'OTHER': 8,
                    'TECH': 10, 
                    'DEV': 11 
                };
                const aU = a.toUpperCase();
                const bU = b.toUpperCase();
                const aW = weights[aU] || 9;
                const bW = weights[bU] || 9;
                if (aW !== bW) return aW - bW;
                return aU.localeCompare(bU);
            });

            groupNames.forEach(tagName => {
                // Each tag gets its own section so its header only sticks while that section is on screen
                const groupSection = document.createElement('section');
                groupSection.className = 'library-group';
                groupSection.dataset.tag = tagName;
                libraryResultsContainer.appendChild(groupSection);

                // Centered header, coloured to match the tag's chip
                const tagHeader = document.createElement('h4');
                tagHeader.className = 'library-tag-header';
                tagHeader.setAttribute('style', this.renderer.tagChipStyle(this.renderer.tagHues([tagName])[0]));
                tagHeader.textContent = tagName;
                groupSection.appendChild(tagHeader);

                // Group items container with NO gap
                const groupContainer = document.createElement('div');
                groupContainer.className = 'library-group-container';
                
                groups[tagName].forEach((item, index) => {
                    const card = this.renderer.createResourceCard(item, 'Resource');
                    card.classList.add('library-item');
                    // The same card can appear in more than one group; keep its id unique
                    if (usedIds.has(card.id)) card.removeAttribute('id');
                    else usedIds.add(card.id);
                    groupContainer.appendChild(card);
                });
                groupSection.appendChild(groupContainer);
            });
        };

        // Highlights a chip and the matching sidebar sub-link. Skips work when nothing changed.
        let activePickTag = null;
        const setActivePick = (tagU) => {
            if (tagU === activePickTag) return;
            activePickTag = tagU;
            this.styleFilterChips(filterBar, tagU);
            document.querySelectorAll('.nav-sublink[data-pick-tag]').forEach(link => {
                link.classList.toggle('active', link.dataset.pickTag === tagU);
            });
        };

        // Scroll-spy: the chip for the section being read lights up; chip clicks smooth-scroll
        const jumpToPicks = this.chipScrollSpy({
            name: 'picks',
            barHost: picksSection,
            topKey: 'ALL',
            isShown: () => libraryResultsContainer.offsetParent !== null,
            getSections: () => [...libraryResultsContainer.querySelectorAll('.library-group')],
            keyOf: g => g.dataset.tag,
            setActive: setActivePick,
            normalize: tag => (tag || 'All').toUpperCase()
        });
        this.filterPicks = jumpToPicks;

        libraryTags.forEach(tag => {
            const tagBtn = document.createElement('button');
            tagBtn.className = 'skill-tag';
            tagBtn.dataset.tag = tag.toUpperCase();
            tagBtn.style.cursor = 'pointer';
            tagBtn.style.transition = 'all 0.2s ease';
            const count = libraryItems.filter(item => item.tags && item.tags.split(this.parser.TAG_SPLIT_REGEX).some(t => t.trim().toUpperCase() === tag.toUpperCase())).length;
            tagBtn.textContent = tag.toUpperCase();
            const countBadge = document.createElement('span');
            countBadge.className = 'tag-count';
            countBadge.textContent = count;
            countBadge.setAttribute('aria-label', `${count} picks`);
            tagBtn.appendChild(countBadge);
            // Same colour the tag gets on the cards below
            tagBtn.classList.add('tag-chip');
            tagBtn.setAttribute('style', this.renderer.tagChipStyle(this.renderer.tagHues([tag])[0]));

            tagBtn.onclick = () => {
                jumpToPicks(tag);
                // replaceState keeps the URL shareable without triggering a hashchange re-render
                const slug = tag.toLowerCase().replace(/\s+/g, '-');
                history.replaceState(null, '', `#/personal/sick-picks-and-plugs/${slug}`);
            };
            filterBar.appendChild(tagBtn);
        });

        // --- SECTION 2: Personal Projects ---
        const h2Container = document.createElement('div');
        h2Container.className = 'personal-section-header';
        
        const h2 = document.createElement('h3');
        h2.className = 'card-title';
        h2.style.margin = '0';
        h2.textContent = 'Personal Projects';
        h2Container.id = 'creations-projects';
        
        h2Container.appendChild(h2);

        const venmoBtn = document.createElement('a');
        venmoBtn.href = "#";
        venmoBtn.target = "_blank";
        venmoBtn.className = "venmo-btn";
        venmoBtn.style.display = "none";
        venmoBtn.innerHTML = `
            <svg class="venmo-icon" viewBox="-2 -2 28 28" xmlns="http://www.w3.org/2000/svg">
                <path d="M17.88 4.94c.52.85.75 1.72.75 2.83 0 3.52-3 8.1-5.45 11.31H8.66l-2.23-13.36 4.88-.46 1.19 9.51c1.1-1.8 2.47-4.63 2.47-6.55 0-1.05-.18-1.77-.46-2.36l3.37.02z" />
            </svg> Support
        `;
        h2Container.appendChild(venmoBtn);
        
        // Append elements to projects section
        const gridContainer = document.createElement('div');
        gridContainer.className = 'projects-vertical-stack';
        projectsSection.appendChild(h2Container);
        projectsSection.appendChild(gridContainer);

        // Initial render of library items
        renderLibrary();
        this.styleFilterChips(filterBar, 'All');

        // Projects below - Pulls from both Professional and Personal
        const allProjects = [
            ...(this.content.projects || []).map(p => ({ ...p, description: p.portfolio || p.description, category: 'Professional' })),
            ...(this.content['personal projects'] || []).map(p => ({ ...p, category: 'Personal' }))
        ];
        allProjects.sort((a, b) => this.parser.parseDateRange(b.dates).end - this.parser.parseDateRange(a.dates).end);
        
        allProjects.forEach(project => {
            gridContainer.appendChild(this.renderer.createProjectCard(project, null, false));
        });

        // Show the project total in the sidebar, matching the pick tags, e.g. "Personal Projects (5)"
        const projectsLink = document.getElementById('nav-personal-projects');
        if (projectsLink) {
            let badge = projectsLink.querySelector('.nav-count');
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'nav-count';
                projectsLink.appendChild(badge);
            }
            badge.textContent = `(${allProjects.length})`;
        }

        // --- SECTION 2b: Threads posts, also under Creations ---
        this.renderThreadsFeed(projectsSection);

        // Update contact venmo links if they exist
        if (this.content.contact && this.content.contact.venmo) {
            venmoBtn.href = this.content.contact.venmo;
            venmoBtn.style.display = 'inline-flex';
        }

        // Sync visibility with current hash
        if (typeof window.switchPersonalView === 'function') {
            const hash = window.location.hash;
            if (window.isCreationsHash?.(hash)) {
                window.switchPersonalView('creations', false);
                // The Threads section did not exist yet when the router first ran.
                window.scrollToThreadsIfRequested?.(hash);
            } else if (hash.startsWith('#/personal')) {
                window.switchPersonalView('picks', false);
                if (typeof window.pickTagFromHash === 'function') jumpToPicks(window.pickTagFromHash(hash));
            }
        }
    }

    /**
     * Highlights the active chip in a personal filter bar.
     */
    /**
     * Keeps a sticky element just under the page's own sticky header. On phones the sidebar
     * becomes a sticky top bar, so the offset is its height; on desktop it is fixed at the side, so 0.
     */
    /**
     * Scroll-spy for a sticky chip bar. While scrolling, setActive(key) gets the section whose
     * top has reached the bar. Returns jump(key), which lights that chip and smooth-scrolls to
     * its section (topKey scrolls to the top of the page). `name` keeps one set of listeners
     * per bar, so re-rendering a bar replaces its old spy instead of stacking another.
     */
    chipScrollSpy({ name, barHost, topKey, isShown, getSections, keyOf, setActive, normalize = k => k }) {
        // While a chip click is smooth-scrolling, the spy waits; otherwise the highlight
        // would flicker through every section on the way.
        let paused = false;
        let resumeTimer;
        const spy = () => {
            if (paused || !isShown()) return;
            const sections = getSections();
            if (!sections.length) return;

            // A section is "current" once its top reaches the sticky chip bar
            const barBottom = parseFloat(getComputedStyle(barHost).getPropertyValue('--below-filter-bar')) || 0;
            const line = barBottom + 24;
            let current = topKey;
            sections.forEach(s => {
                if (s.getBoundingClientRect().top <= line) current = keyOf(s);
            });
            // The last sections can't reach the bar, so the bottom of the page counts as the last one
            const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
            if (atBottom && current !== topKey) current = keyOf(sections[sections.length - 1]);
            setActive(current);
        };
        // After a chip jump the clicked chip stays lit (it may not line up exactly, e.g. a short
        // section at the bottom of the page); the spy takes over again on the next real scroll.
        const resume = () => {
            clearTimeout(resumeTimer);
            paused = false;
        };
        let frame = 0;
        const onScroll = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => { frame = 0; spy(); });
        };

        this.spyCleanups ??= {};
        this.spyCleanups[name]?.();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('scrollend', resume);
        // The user grabbing the page ends a chip jump early
        window.addEventListener('wheel', resume, { passive: true });
        window.addEventListener('touchstart', resume, { passive: true });
        this.spyCleanups[name] = () => {
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('scrollend', resume);
            window.removeEventListener('wheel', resume);
            window.removeEventListener('touchstart', resume);
            clearTimeout(resumeTimer);
        };

        return (rawKey) => {
            const key = normalize(rawKey);
            setActive(key);
            const target = key === topKey ? null : getSections().find(s => keyOf(s) === key);
            // Let any view switch / layout settle before scrolling. The offset is computed by hand
            // because scrollIntoView lands too high under the sticky mobile top bar.
            requestAnimationFrame(() => {
                const top = target
                    ? target.getBoundingClientRect().top + window.scrollY - parseFloat(getComputedStyle(target).scrollMarginTop || 0)
                    : 0;
                const maxTop = document.documentElement.scrollHeight - window.innerHeight;
                // Already there: no scroll will happen, so no scrollend either
                if (Math.abs(Math.min(top, maxTop) - window.scrollY) < 2) return;

                paused = true;
                // Fallback for browsers without the scrollend event
                clearTimeout(resumeTimer);
                resumeTimer = setTimeout(resume, 1200);
                window.scrollTo({ top, behavior: 'smooth' });
            });
        };
    }

    stickBelowHeader(el, name = 'picks') {
        const header = document.querySelector('.sidebar');
        const update = () => {
            const stuck = header && getComputedStyle(header).position === 'sticky';
            const top = stuck ? Math.round(header.getBoundingClientRect().height) : 0;
            el.style.top = `${top}px`;
            // Section headers stick just under this bar
            el.parentElement?.style.setProperty('--below-filter-bar', `${top + el.offsetHeight}px`);
        };
        // A bar can be re-rendered, so drop its previous listeners first
        this.stickyCleanups ??= {};
        this.stickyCleanups[name]?.();
        let observer;
        window.addEventListener('resize', update);
        if (header && window.ResizeObserver) {
            observer = new ResizeObserver(update);
            observer.observe(header);
            observer.observe(el); // the bar gets taller when its chips wrap
        }
        requestAnimationFrame(update);
        this.stickyCleanups[name] = () => {
            window.removeEventListener('resize', update);
            observer?.disconnect();
        };
    }

    styleFilterChips(filterBar, filterTag) {
        filterBar.querySelectorAll('.skill-tag').forEach(btn => {
            const btnTag = btn.dataset.tag || btn.textContent.toUpperCase();
            const isSelected = btnTag === filterTag.toUpperCase();
            btn.setAttribute('aria-pressed', String(isSelected));

            // Coloured tag chips get their look from CSS (.tag-chip / .is-active)
            if (btn.classList.contains('tag-chip')) {
                btn.classList.toggle('is-active', isSelected);
                return;
            }

            if (isSelected) {
                btn.style.background = 'var(--primary-blue)';
                btn.style.color = '#fff';
                btn.style.borderColor = 'transparent';
                btn.style.opacity = '1';
                btn.style.boxShadow = 'var(--shadow-sm)';
            } else {
                btn.style.background = 'transparent';
                btn.style.color = 'var(--text-secondary)';
                btn.style.borderColor = 'var(--border-color)';
                btn.style.opacity = '0.7';
                btn.style.boxShadow = 'none';
            }
        });
    }

    /**
     * Renders the "On Threads" part of Creations from docs/personal_content/threads.md.
     * Threads has no profile-feed embed, so each listed post is embedded on its own.
     */
    renderThreadsFeed(parent) {
        const info = this.content.threads || {};
        const handle = (info.handle || '').replace(/^@/, '');
        if (!handle) return;
        const profileUrl = info.url || `https://www.threads.com/@${handle}`;

        const POST_URL = /^https:\/\/(www\.)?threads\.(com|net)\/@[\w.]+\/post\/[\w-]+\/?(\?.*)?$/;
        const posts = (this.content['threads posts'] || []).filter(post => {
            const ok = POST_URL.test(post.link || '');
            if (!ok) console.warn('Skipping Threads post with an unrecognized link:', post.title, post.link);
            return ok;
        });

        const header = document.createElement('div');
        header.className = 'personal-section-header threads-section-header';
        header.id = 'threads-section';

        const title = document.createElement('h3');
        title.className = 'card-title';
        title.style.margin = '0';
        title.textContent = 'On Threads';
        header.appendChild(title);

        const follow = document.createElement('a');
        follow.className = 'threads-follow-btn';
        follow.href = profileUrl;
        follow.target = '_blank';
        follow.rel = 'noopener';
        follow.innerHTML = `${ContentLoader.THREADS_ICON}<span></span>`;
        follow.querySelector('span').textContent = `@${handle}`;
        header.appendChild(follow);
        parent.appendChild(header);

        if (posts.length === 0) {
            const empty = document.createElement('a');
            empty.className = 'card threads-empty';
            empty.href = profileUrl;
            empty.target = '_blank';
            empty.rel = 'noopener';
            empty.innerHTML = `
                ${ContentLoader.THREADS_ICON}
                <div>
                    <div class="threads-empty-title">Sick picks, builds, and dev posts live on Threads</div>
                    <div class="threads-empty-sub">Nothing pinned here yet. Catch the latest at <strong></strong> →</div>
                </div>`;
            empty.querySelector('strong').textContent = `@${handle}`;
            parent.appendChild(empty);
            return;
        }

        const ORDER = { PICKS: 1, PROJECTS: 2, DEV: 3 };
        const tagsOf = (post) => (post.tags || '').split(this.parser.TAG_SPLIT_REGEX).map(t => t.trim().toUpperCase()).filter(Boolean);
        const allTags = [...new Set(posts.flatMap(tagsOf))]
            .sort((a, b) => (ORDER[a] || 9) - (ORDER[b] || 9) || a.localeCompare(b));

        const filterBar = document.createElement('div');
        filterBar.className = 'card-tags personal-filter-bar';
        if (allTags.length > 0) parent.appendChild(filterBar);

        const feed = document.createElement('div');
        feed.className = 'threads-feed';
        parent.appendChild(feed);

        // Embeds are built once; filtering only hides them so iframes are not reloaded.
        const items = posts.map(post => {
            const item = document.createElement('div');
            item.className = 'threads-post';

            const quote = document.createElement('blockquote');
            quote.className = 'text-post-media';
            quote.dataset.textPostPermalink = post.link;
            quote.dataset.textPostVersion = '0';

            // Shown until embed.js swaps in the iframe, and kept if it never loads.
            const fallback = document.createElement('a');
            fallback.className = 'threads-fallback';
            fallback.href = post.link;
            fallback.target = '_blank';
            fallback.rel = 'noopener';
            fallback.innerHTML = `${ContentLoader.THREADS_ICON}<span>View post on Threads</span>`;
            quote.appendChild(fallback);

            item.appendChild(quote);
            feed.appendChild(item);
            return { item, tags: tagsOf(post) };
        });

        const applyFilter = (tag) => {
            items.forEach(({ item, tags }) => {
                item.style.display = tag === 'All' || tags.includes(tag.toUpperCase()) ? '' : 'none';
            });
            this.styleFilterChips(filterBar, tag);
        };

        ['All', ...allTags].forEach(tag => {
            const btn = document.createElement('button');
            btn.className = 'skill-tag';
            btn.dataset.tag = tag.toUpperCase();
            btn.textContent = tag.toUpperCase();
            btn.style.cursor = 'pointer';
            btn.style.transition = 'all 0.2s ease';
            if (tag !== 'All') {
                btn.classList.add('tag-chip');
                btn.setAttribute('style', this.renderer.tagChipStyle(this.renderer.tagHues([tag])[0]));
            }
            btn.onclick = () => applyFilter(tag);
            filterBar.appendChild(btn);
        });
        applyFilter('All');

        this.loadThreadsEmbedScript();
    }

    /**
     * (Re)loads Threads' embed.js so it converts any blockquotes added after page load.
     */
    loadThreadsEmbedScript() {
        document.querySelectorAll('script[data-threads-embed]').forEach(s => s.remove());
        const script = document.createElement('script');
        script.async = true;
        script.src = 'https://www.threads.com/embed.js';
        script.dataset.threadsEmbed = '';
        document.body.appendChild(script);
    }

    static THREADS_ICON = '<svg class="threads-icon" viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 7.847c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221z"/></svg>';

    /**
     * Proxy to Search module.
     */
    performSearch(query, options) {
        this.search.performSearch(query, options);
    }

    renderSuggestedTags() {
        this.search.renderSuggestedTags();
    }

    handleSearchFromHash() {
        const hash = window.location.hash;
        if (hash.startsWith('#/professional/search')) {
            const searchPart = hash.includes('?') ? hash.split('?')[1] : '';
            const params = new URLSearchParams(searchPart);
            const tag = params.get('tag');
            const q = params.get('q');
            const query = tag || q;
            
            if (query) {
                const searchInput = document.querySelector('#search-input');
                if (searchInput) searchInput.value = query;
                this.performSearch(query, { exactTag: Boolean(tag) });
            }
            
            if (typeof window.switchView === 'function') {
                window.switchView('search', false);
            }
        }
    }
}
