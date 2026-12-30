# Portfolio

A portfolio site that reads my public GitHub projects once a day and shows which languages I wrote them in.

## Put it online

1. On GitHub, create a **public** repo named `lgunasek93.github.io`, with the default branch `main`.
2. Upload everything in this folder. `.github` is a hidden folder, so check that it made it. On a Mac, press Cmd+Shift+. in Finder to show it. If it is missing, choose Add file > Create new file, name it `.github/workflows/update.yml`, and paste in that file's contents.
3. Open Settings > Pages and set Source to **GitHub Actions**.
4. Open Actions > Update portfolio > Run workflow. An earlier run may have failed because step 3 wasn't done yet; that's fine.

The site appears at https://lgunasek93.github.io.

## Change what it shows

Edit `config.json`. Saving to `main` republishes the site.

| Setting | What it does |
|---|---|
| `name`, `tagline` | Replace the name and bio from your GitHub profile |
| `categories` | Category names and the GitHub repo topics that put a project in each |
| `categoryByLanguage` | Category for repos with no matching topic, by main language |
| `projects` | Title, description, category, demo link, credit line or images for one repo, by repo name. Put image files in `site/images` |
| `privateProjects` | Projects to show without their code. See below |
| `hideRepos` | Repo names to leave out |
| `extraCommitEmails` | Other emails whose commits are yours. These are visible in a public repo |
| `includeForks` | Set to `true` to include forked repos |
| `ignorePaths` | Extra file paths to skip, as regular expressions |

## Show a project but keep its code private

Add an entry to `privateProjects` in `config.json`. The site shows only what you write there, and never reads the private repo.

```json
"privateProjects": [
  {
    "title": "My app",
    "description": "What it does and how it works.",
    "category": "iPhone apps",
    "last": "2026-12-29",
    "layout": "phone",
    "languages": { "Swift": 12000 },
    "images": [{ "src": "images/my-app-1.webp", "alt": "Home screen" }]
  }
]
```

Only `title` is required. Use `"layout": "phone"` for tall screenshots. `languages` adds line counts to the totals; leave it out to keep them off the site. Images and text in this repo are public even when the project's code is not.

## Write a blog post

Add a file to `posts` named with the date and a short title, such as `2026-12-29-what-i-learned.md`. Copy `posts/_template.md` to start. The Blog tab appears once there is at least one post.

Posts are written in Markdown. Put pictures in `site/images` and link to them as `/images/name.png`. Add `draft: true` at the top to keep a post off the site; the file itself is still visible in this public repo.

## How code is counted

Lines added in your commits on each repo's main branch, sorted by file extension. Merge commits, installed packages, build output, minified files, data and documentation are skipped. Notebooks count code cells only.

This repo and your profile README repo are left out. To see each repo's count, and any commits not counted as yours, open the latest run under Actions.

GitHub pauses scheduled runs in public repos after 60 days without activity in the repo. Re-enable it from the Actions tab.
