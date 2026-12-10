# Maintenance

This chapter is how Campfire is kept running once it is in people's hands. Three things carry a version – the web image and the two shells – and each is released on its own schedule, when someone starts its release, as a GitHub Release with a changelog. The web's dev site follows the `dev` branch, and staging and prod run the version pinned for them in the infrastructure repository, staging first. How the shells reach a phone, and how anyone learns that something has broken, are open decisions, and the pages say what shapes them.

| Part                       | What it covers                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| [Release](./release)       | How each artifact is versioned and released, and how the web reaches dev, staging, and prod |
| [Monitoring](./monitoring) | Errors, usage, and whether the back-end answers – and what shapes that open decision        |

Each open decision is recorded as an ADR once it is made, and the page that names it describes what was chosen.
