import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import {BrowserRouter} from 'react-router'
import { Toaster } from 'react-hot-toast'

document.documentElement.setAttribute('data-theme', localStorage.getItem('theme') || 'autumn');
// Remove legacy persisted access tokens from earlier app versions.
localStorage.removeItem('token');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
      <Toaster/>
    </BrowserRouter>
  </StrictMode>,
)
