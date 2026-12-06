import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// No StrictMode: the 3D engine owns a WebGL context and global input listeners,
// and a double mount in development would briefly create two of each.
createRoot(document.getElementById('root')!).render(<App />);
