import React, { useState } from 'react';
import './App.css';
import VideoScene from './VideoScene';

function App() {
  const [videoUrl, setVideoUrl] = useState(null);
  const [backgroundImageUrl, setBackgroundImageUrl] = useState(null);
  const [videoPosition, setVideoPosition] = useState([0, 0, 0]);
  const [backgroundPosition, setBackgroundPosition] = useState([0, 0, -30]);
  const [selectedColor, setSelectedColor] = useState('#00ff00');
  const [enableColorPick, setEnableColorPick] = useState(false); // For re-picking colors

  const handleSelectBackground = async () => {
    if (!window.electronAPI) {
      alert('Electron API not available');
      return;
    }

    const filePath = await window.electronAPI.selectImageFile();
    if (filePath) {
      const imageUrl = await window.electronAPI.getImageUrl(filePath);
      setBackgroundImageUrl(imageUrl);
      setBackgroundPosition([0, 0, -30]); // Reset to default position
    }
  };

  const handleSelectVideo = async () => {
    if (!window.electronAPI) {
      alert('Electron API not available');
      return;
    }

    const filePath = await window.electronAPI.selectVideoFile();
    if (filePath) {
      const url = await window.electronAPI.getVideoUrl(filePath);
      setVideoUrl(url);
      setVideoPosition([0, 0, 0]); // Reset to center
      setEnableColorPick(false); // Reset color pick mode
    }
  };

  const handleColorPick = (color) => {
    setSelectedColor(color);
    // Don't disable color pick mode automatically - allow re-picking if needed
  };

  return (
    <div className="App">
      <div className="container">
        <div className="content">
          <div className="upload-section">
            <div className="video-preview">
              {(videoUrl || backgroundImageUrl) ? (
                <VideoScene 
                  videoUrl={videoUrl} 
                  backgroundImageUrl={backgroundImageUrl}
                  keyColor={selectedColor}
                  onVideoPositionChange={(position) => setVideoPosition(position)}
                  externalVideoPosition={videoPosition}
                  onBackgroundPositionChange={(position) => setBackgroundPosition(position)}
                  externalBackgroundPosition={backgroundPosition}
                  onColorPick={handleColorPick}
                  enableColorPick={enableColorPick}
                />
              ) : (
                <div className="upload-placeholder">
                  <div className="upload-icon">🖼️</div>
                  <p>First, select a background image</p>
                  <p style={{ fontSize: '0.9rem', marginTop: '10px', color: '#888' }}>
                    Then select a video to remove the green screen
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginTop: '30px' }}>
                    <button className="btn btn-primary" onClick={handleSelectBackground}>
                      📷 Select Background Image
                    </button>
                    <button className="btn btn-primary" onClick={handleSelectVideo} disabled={!backgroundImageUrl}>
                      🎬 Select Video
                    </button>
                  </div>
                  {!backgroundImageUrl && (
                    <p style={{ fontSize: '0.8rem', marginTop: '15px', color: '#aaa', fontStyle: 'italic' }}>
                      Please select background image first
                    </p>
                  )}
                </div>
              )}
            </div>

            {(videoUrl || backgroundImageUrl) && (
              <div className="video-controls">
                <div className="btn-row">
                  <button className="btn btn-primary" onClick={handleSelectBackground}>
                    📷 Change Background
                  </button>
                  <button className="btn btn-primary" onClick={handleSelectVideo}>
                    🎬 Change Video
                  </button>
                  {videoUrl && (
                    <button 
                      className="btn btn-primary" 
                      onClick={() => setEnableColorPick(!enableColorPick)}
                      style={{ 
                        background: enableColorPick ? '#e91e63' : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
                      }}
                    >
                      {enableColorPick ? '✓ Re-pick Color Mode' : '🎨 Re-pick Color'}
                    </button>
                  )}
                </div>
                {selectedColor && (
                  <div style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '10px', 
                    padding: '8px 15px',
                    background: '#f0f0f0',
                    borderRadius: '5px'
                  }}>
                    <span style={{ fontSize: '0.85rem', color: '#666', fontWeight: '500' }}>Selected Color:</span>
                    <div style={{ 
                      width: '30px', 
                      height: '30px', 
                      backgroundColor: selectedColor, 
                      border: '2px solid #333',
                      borderRadius: '4px',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                    }}></div>
                    <span style={{ fontSize: '0.85rem', color: '#666', fontFamily: 'monospace' }}>{selectedColor}</span>
                  </div>
                )}
                <p style={{ fontSize: '0.85rem', color: '#666', textAlign: 'center', margin: 0, lineHeight: '1.4' }}>
                  {enableColorPick 
                    ? '🖱️ Click on any color in the video to change transparency color' 
                    : videoUrl 
                      ? '🖱️ Click on the green screen (or any color) to make it transparent • 💡 Drag to position'
                      : '💡 Drag the image to position it'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
