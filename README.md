# INFINITE

> **A journey through the infinite, written in ASCII.**

INFINITE is an experimental generative art experience that transforms ASCII characters into a living, cinematic digital environment. A staircase suspended in the void, distant stars and planets, and a solitary figure walking toward a door of light form a visual journey through an endless space.

Built with Rust and powered by the elegance of ASCII art, INFINITE explores how simple text characters can become something atmospheric, expressive, and visually captivating. Every character contributes to the composition, turning a traditionally minimal medium into an immersive piece of digital art.

<p align="center">
  <a href="https://github.com/MichaelAcostaDev/Infinite">
    <img src="https://img.shields.io/badge/Source%20Code-GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="Source Code">
  </a>
  <img src="https://img.shields.io/badge/Built%20with-Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Built with Rust">
  <img src="https://img.shields.io/badge/Art-ASCII-FFFFFF?style=for-the-badge&logoColor=black" alt="ASCII Art">
  <img src="https://img.shields.io/badge/Platform-Web%20%2B%20Desktop-555555?style=for-the-badge" alt="Web and Desktop">
</p>

<p align="center">
  <a href="https://github.com/MichaelAcostaDev/Infinite">Source code</a>
</p>

## ✨ The experience

INFINITE is designed as a visual experience rather than a conventional application. There are no dashboards, menus, or unnecessary controls. The artwork itself takes center stage.

Its identity is built around ASCII art: a medium where individual characters, symbols, and spacing work together to create depth, movement, and atmosphere. What may appear simple at first becomes an intricate visual composition, demonstrating the artistic potential of text-based graphics.

The experience combines:

- **ASCII generative art:** characters form the environment, structures, and visual elements that define the experience.
- **A surreal environment:** a suspended staircase, celestial bodies, stars, and a distant doorway create a sense of scale and mystery.
- **Dynamic animation:** movement and transitions bring the composition to life.
- **Particle effects:** atmospheric elements add depth and movement to the surrounding space.
- **Cinematic presentation:** light, contrast, distortion, and layered visual effects shape the overall experience.
- **Minimal interface:** the artwork remains the focus, without conventional application controls.
- **Web and desktop:** the same visual experience is available through the browser and a native desktop application.

## 🏗️ Technology

| Component | Technology | Purpose |
| --- | --- | --- |
| Desktop application | Rust and Tauri 2 | Provides the native desktop environment and application lifecycle. |
| Web experience | HTML | Defines the application interface. |
| Styling | CSS | Controls the visual presentation and atmospheric effects. |
| Animation and interaction | JavaScript | Drives the generative experience, animation, and visual behavior. |
| Animation library | Anime.js | Supports motion and animation sequences. |
| Rendering | Canvas 2D | Draws and updates the generative visual composition. |

The project uses a shared frontend for both web and desktop. Rust, through Tauri, provides the native desktop application layer, while the visual experience continues to run through the browser-based rendering technologies.

## 🧠 Technical approach

INFINITE combines a lightweight web frontend with a Rust-powered desktop application.

Rather than rewriting the visual engine in Rust, the project keeps rendering and animation in the technologies best suited to the existing experience. Rust is responsible for the desktop application layer, while HTML, CSS, and JavaScript maintain the same visual behavior across platforms.

This approach avoids maintaining separate web and desktop experiences and keeps the project focused on its primary purpose: generative ASCII art.

## 🚀 Getting started

### Run in a browser

No Rust or Node.js installation is required to experience the web version.

1. Clone the repository:

   ```bash
   git clone https://github.com/MichaelAcostaDev/Infinite.git
   ```

2. Open the downloaded project folder.
3. Open `index.html` in your browser.

### Run the desktop application

The desktop version requires Rust, Cargo, and the platform dependencies for Tauri 2.

1. Install Rust using [rustup](https://rustup.rs/).
2. Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system.
3. Open a terminal in the project directory.
4. Navigate to the desktop application:

   ```bash
   cd src-tauri
   ```

5. Run the application:

   ```bash
   cargo tauri dev
   ```

### Build the desktop application

To generate a distributable desktop build:

```bash
cargo tauri build
```

The resulting installers and application bundles are generated in the Tauri build output directory. Build the application on the target operating system to generate its corresponding installer.

## 🤖 AI-assisted development

Artificial intelligence tools were used during the development process as assistance for research, technical exploration, problem-solving, code refinement, and experimentation with visual ideas.

AI served as a development aid, not as a replacement for the project's creative direction, technical decisions, or implementation work. The final experience reflects an iterative process of design, experimentation, and refinement.

## 👤 Author

**Michael Acosta**

- [GitHub](https://github.com/MichaelAcostaDev)
- [LinkedIn](https://www.linkedin.com/in/michael-acosta-dev/)

## 🙏 Credits

- [Rust](https://www.rust-lang.org/) — systems programming language.
- [Tauri](https://tauri.app/) — framework for building desktop applications.
- [Anime.js](https://animejs.com/) — animation library.
- [MDN Web Docs](https://developer.mozilla.org/) — web development documentation and references.

## 📄 License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.