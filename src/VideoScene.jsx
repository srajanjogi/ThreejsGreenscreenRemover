import React, { useRef, useState, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

// Chroma key shader
const chromaKeyShader = {
  uniforms: {
    tDiffuse: { value: null },
    keyColor: { value: new THREE.Color(0x00ff00) },
    threshold: { value: 0.3 },
    smoothness: { value: 0.1 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 keyColor;
    uniform float threshold;
    uniform float smoothness;
    varying vec2 vUv;
    
    void main() {
      vec4 texColor = texture2D(tDiffuse, vUv);
      
      // Calculate distance from key color
      float distance = length(texColor.rgb - keyColor);
      
      // Smooth chroma key
      float alpha = smoothstep(threshold, threshold + smoothness, distance);
      
      gl_FragColor = vec4(texColor.rgb, alpha);
    }
  `
};

// Background plane component
function BackgroundPlane({ imageUrl, position = [0, 0, -30], onPositionChange }) {
  const meshRef = useRef();
  const materialRef = useRef(null);
  const [texture, setTexture] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragOffsetRef = useRef(new THREE.Vector3());
  const [imageDimensions, setImageDimensions] = useState({ width: 30, height: 30 });
  const { camera, raycaster, pointer } = useThree();

  useEffect(() => {
    if (!imageUrl) {
      setTexture(null);
      return;
    }

    const loader = new THREE.TextureLoader();
    loader.load(
      imageUrl,
      (loadedTexture) => {
        console.log('Background image loaded successfully:', imageUrl);
        loadedTexture.flipY = true;
        loadedTexture.needsUpdate = true;
        // Scale the plane to match image aspect ratio
        if (loadedTexture.image) {
          const aspect = loadedTexture.image.width / loadedTexture.image.height;
          const baseScale = 30;
          const newWidth = aspect > 1 ? baseScale : baseScale * aspect;
          const newHeight = aspect > 1 ? baseScale / aspect : baseScale;
          console.log('Setting image dimensions:', { width: newWidth, height: newHeight, aspect });
          setImageDimensions({
            width: newWidth,
            height: newHeight
          });
        }
        // Set texture after dimensions are calculated
        setTexture(loadedTexture);
      },
      (progress) => {
        console.log('Loading progress:', progress);
      },
      (error) => {
        console.error('Error loading background image:', error);
        console.error('Image URL:', imageUrl);
      }
    );

    return () => {
      if (texture) {
        texture.dispose();
      }
    };
  }, [imageUrl]);

  // Update material when texture changes
  useEffect(() => {
    if (materialRef.current && texture) {
      materialRef.current.map = texture;
      materialRef.current.needsUpdate = true;
    }
  }, [texture]);

  // Handle dragging with raycasting - constrain to horizontal and vertical movement only
  useFrame(() => {
    if (isDragging && meshRef.current) {
      raycaster.setFromCamera(pointer, camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -meshRef.current.position.z);
      const intersectionPoint = new THREE.Vector3();
      raycaster.ray.intersectPlane(plane, intersectionPoint);
      
      if (intersectionPoint) {
        // Only update X and Y positions, keep Z fixed
        meshRef.current.position.x = intersectionPoint.x - dragOffsetRef.current.x;
        meshRef.current.position.y = intersectionPoint.y - dragOffsetRef.current.y;
        // Keep Z position fixed
        meshRef.current.position.z = position[2];
        
        if (onPositionChange) {
          onPositionChange(meshRef.current.position.clone());
        }
      }
    }
  });

  // Handle pointer events
  const handlePointerDown = (event) => {
    event.stopPropagation();
    
    if (event.intersections && event.intersections.length > 0) {
      const intersection = event.intersections[0];
      dragOffsetRef.current.set(
        intersection.point.x - meshRef.current.position.x,
        intersection.point.y - meshRef.current.position.y,
        0
      );
    }
    
    setIsDragging(true);
    event.target.setPointerCapture(event.pointerId);
    document.body.style.cursor = 'grabbing';
  };

  const handlePointerMove = (event) => {
    if (isDragging) {
      // The dragging is handled in useFrame via raycaster
      event.stopPropagation();
    }
  };

  const handlePointerUp = (event) => {
    setIsDragging(false);
    event.target.releasePointerCapture(event.pointerId);
    document.body.style.cursor = 'default';
  };

  if (!imageUrl) return null;

  return (
    <mesh 
      ref={meshRef} 
      position={position}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      <planeGeometry args={[imageDimensions.width, imageDimensions.height]} key={`${imageDimensions.width}-${imageDimensions.height}`} />
      {texture ? (
        <meshBasicMaterial 
          key={texture.uuid}
          ref={materialRef}
          map={texture}
          side={THREE.DoubleSide}
          transparent={false}
        />
      ) : (
        <meshBasicMaterial 
          color={0xe0e0e0}
          side={THREE.DoubleSide}
        />
      )}
    </mesh>
  );
}

// Component for a single video plane
function VideoPlane({ videoUrl, position = [0, 0, 0], onPositionChange, keyColor, onColorPick, enableColorPick }) {
  const meshRef = useRef();
  const videoRef = useRef(null);
  const textureRef = useRef(null);
  const materialRef = useRef(null);
  const basicMaterialRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [chromaKeyEnabled, setChromaKeyEnabled] = useState(false);
  const dragOffsetRef = useRef(new THREE.Vector3());
  const clickStartTimeRef = useRef(0);
  const clickPositionRef = useRef(null);
  const [videoDimensions, setVideoDimensions] = useState({ width: 12, height: 12 });
  const { camera, raycaster, pointer, gl } = useThree();

  // Create video element and texture
  useEffect(() => {
    if (!videoUrl) return;

    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.src = videoUrl;
    
    videoRef.current = video;

    const handleLoadedMetadata = () => {
      video.play().catch(e => console.log('Video play failed:', e));
      const aspect = video.videoWidth / video.videoHeight;
      const scale = 12; // Base scale - increased for better visibility
      setVideoDimensions({
        width: aspect > 1 ? scale : scale * aspect,
        height: aspect > 1 ? scale / aspect : scale
      });
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);

    const texture = new THREE.VideoTexture(video);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    textureRef.current = texture;

    // Create basic material for original video (no chroma key)
    const basicMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: false
    });
    basicMaterialRef.current = basicMaterial;

    // Create shader material for chroma key
    const shaderMaterial = new THREE.ShaderMaterial({
      uniforms: {
        ...chromaKeyShader.uniforms,
        tDiffuse: { value: texture },
        keyColor: { value: new THREE.Color(keyColor || 0x00ff00) }
      },
      vertexShader: chromaKeyShader.vertexShader,
      fragmentShader: chromaKeyShader.fragmentShader,
      transparent: true,
      depthWrite: false
    });
    
    materialRef.current = shaderMaterial;

    // Initial load
    if (video.readyState >= 2) {
      handleLoadedMetadata();
    }

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.pause();
      video.src = '';
      if (textureRef.current) {
        textureRef.current.dispose();
      }
      if (materialRef.current) {
        materialRef.current.dispose();
      }
      if (basicMaterialRef.current) {
        basicMaterialRef.current.dispose();
      }
    };
  }, [videoUrl]);

  // Reset chroma key when video changes
  useEffect(() => {
    setChromaKeyEnabled(false);
  }, [videoUrl]);

  // Pause/resume video when color pick mode is enabled/disabled
  useEffect(() => {
    if (!videoRef.current) return;

    if (enableColorPick) {
      // Pause video when color pick mode is enabled
      if (!videoRef.current.paused) {
        videoRef.current.pause();
      }
    } else {
      // Resume video when color pick mode is disabled (if video is paused)
      if (videoRef.current.paused) {
        videoRef.current.play().catch(e => console.log('Video play failed:', e));
      }
    }
  }, [enableColorPick]);

  // Update key color when it changes
  useEffect(() => {
    if (materialRef.current && keyColor && chromaKeyEnabled) {
      materialRef.current.uniforms.keyColor.value.set(keyColor);
    }
  }, [keyColor, chromaKeyEnabled]);

  // Sample color from video at clicked position
  const sampleColorAtPoint = (intersection) => {
    if (!videoRef.current || !textureRef.current) return;

    const video = videoRef.current;
    
    // Create a canvas to sample the pixel
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    
    // Draw current video frame
    ctx.drawImage(video, 0, 0);
    
    // Calculate UV coordinates from intersection
    const worldPoint = intersection.point;
    const mesh = meshRef.current;
    
    // Get local position
    const localPoint = worldPoint.clone().sub(mesh.position);
    
    // Convert to UV coordinates (assuming plane is centered at origin)
    const u = (localPoint.x / videoDimensions.width) + 0.5;
    const v = 0.5 - (localPoint.y / videoDimensions.height);
    
    // Clamp UV coordinates
    const clampedU = Math.max(0, Math.min(1, u));
    const clampedV = Math.max(0, Math.min(1, v));
    
    // Sample pixel
    const x = Math.floor(clampedU * canvas.width);
    const y = Math.floor(clampedV * canvas.height);
    
    const imageData = ctx.getImageData(x, y, 1, 1);
    const [r, g, b] = imageData.data;
    
    // Convert to hex
    const hex = '#' + [r, g, b].map(x => {
      const hex = x.toString(16);
      return hex.length === 1 ? '0' + hex : hex;
    }).join('');
    
    console.log('Color picked:', hex, 'RGB:', r, g, b);
    
    // Enable chroma key and set the color
    setChromaKeyEnabled(true);
    
    // Resume video after color is picked (unless in re-pick mode)
    if (!enableColorPick && video.paused) {
      video.play().catch(e => console.log('Video play failed:', e));
    }
    
    if (onColorPick) {
      onColorPick(hex);
    }
  };


  // Update video texture and handle dragging in render loop
  useFrame((state, delta) => {
    if (textureRef.current && videoRef.current && videoRef.current.readyState >= 2) {
      textureRef.current.needsUpdate = true;
    }

    // Handle dragging with raycasting - constrain to horizontal and vertical movement only
    if (isDragging && meshRef.current) {
      raycaster.setFromCamera(pointer, camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -meshRef.current.position.z);
      const intersectionPoint = new THREE.Vector3();
      raycaster.ray.intersectPlane(plane, intersectionPoint);
      
      if (intersectionPoint) {
        // Only update X and Y positions, keep Z fixed
        meshRef.current.position.x = intersectionPoint.x - dragOffsetRef.current.x;
        meshRef.current.position.y = intersectionPoint.y - dragOffsetRef.current.y;
        // Keep Z position fixed - no movement in depth
        meshRef.current.position.z = position[2];
        
        if (onPositionChange) {
          onPositionChange(meshRef.current.position.clone());
        }
      }
    }
  });

  // Handle pointer events
  const handlePointerDown = (event) => {
    event.stopPropagation();
    
    clickStartTimeRef.current = Date.now();
    if (event.intersections && event.intersections.length > 0) {
      clickPositionRef.current = event.intersections[0].point.clone();
      const intersection = event.intersections[0];
      dragOffsetRef.current.set(
        intersection.point.x - meshRef.current.position.x,
        intersection.point.y - meshRef.current.position.y,
        0
      );
    }
    
    setIsDragging(true);
    event.target.setPointerCapture(event.pointerId);
    document.body.style.cursor = 'grabbing';
  };

  const handlePointerMove = (event) => {
    if (isDragging) {
      // The dragging is handled in useFrame via raycaster
      event.stopPropagation();
    }
  };

  const handlePointerUp = (event) => {
    const clickDuration = Date.now() - clickStartTimeRef.current;
    const wasQuickClick = clickDuration < 200; // Less than 200ms
    
    // If chroma key is not enabled yet, automatically allow color picking on click
    // Or if color pick mode is explicitly enabled for re-picking
    if (wasQuickClick && clickPositionRef.current && (!chromaKeyEnabled || enableColorPick) && event.intersections && event.intersections.length > 0) {
      const endPosition = event.intersections[0].point;
      const distance = clickPositionRef.current.distanceTo(endPosition);
      
      // If the mouse didn't move much, it's a click (color pick)
      if (distance < 0.1) {
        sampleColorAtPoint(event.intersections[0]);
        setIsDragging(false);
        event.target.releasePointerCapture(event.pointerId);
        document.body.style.cursor = (!chromaKeyEnabled || enableColorPick) ? 'crosshair' : 'default';
        return;
      }
    }
    
    setIsDragging(false);
    event.target.releasePointerCapture(event.pointerId);
    document.body.style.cursor = (!chromaKeyEnabled || enableColorPick) ? 'crosshair' : 'default';
  };

  if (!videoUrl || !textureRef.current) return null;

  // Use basic material if chroma key is not enabled, otherwise use shader material
  const currentMaterial = chromaKeyEnabled ? materialRef.current : basicMaterialRef.current;

  if (!currentMaterial) return null;

  const handlePointerEnter = () => {
    // Show crosshair if chroma key is not enabled (can pick color) or if color pick mode is enabled
    if (!chromaKeyEnabled || enableColorPick) {
      document.body.style.cursor = 'crosshair';
    }
  };

  const handlePointerLeave = (event) => {
    handlePointerUp(event);
    if (!isDragging) {
      document.body.style.cursor = 'default';
    }
  };

  return (
    <mesh
      ref={meshRef}
      position={position}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <planeGeometry args={[videoDimensions.width, videoDimensions.height]} />
      <primitive object={currentMaterial} attach="material" />
    </mesh>
  );
}

// Main scene component
function SceneContent({ videoUrl, backgroundImageUrl, keyColor, onVideoPositionChange, externalVideoPosition, onBackgroundPositionChange, externalBackgroundPosition, onColorPick, enableColorPick }) {
  const [videoPosition, setVideoPosition] = useState([0, 0, 0]);
  const [backgroundPosition, setBackgroundPosition] = useState([0, 0, -30]);
  const { scene } = useThree();

  // Ensure scene background stays black
  useEffect(() => {
    if (scene) {
      scene.background = new THREE.Color(0x000000);
    }
  }, [scene, backgroundImageUrl]);

  // Update video position when external position changes
  useEffect(() => {
    if (externalVideoPosition) {
      setVideoPosition(externalVideoPosition);
    }
  }, [externalVideoPosition]);

  // Update background position when external position changes
  useEffect(() => {
    if (externalBackgroundPosition) {
      setBackgroundPosition(externalBackgroundPosition);
    }
  }, [externalBackgroundPosition]);

  const handleVideoPositionChange = (newPosition) => {
    setVideoPosition([newPosition.x, newPosition.y, newPosition.z]);
    if (onVideoPositionChange) {
      onVideoPositionChange([newPosition.x, newPosition.y, newPosition.z]);
    }
  };

  const handleBackgroundPositionChange = (newPosition) => {
    setBackgroundPosition([newPosition.x, newPosition.y, newPosition.z]);
    if (onBackgroundPositionChange) {
      onBackgroundPositionChange([newPosition.x, newPosition.y, newPosition.z]);
    }
  };

  return (
    <>
      {backgroundImageUrl && (
        <group renderOrder={0}>
          <BackgroundPlane 
            imageUrl={backgroundImageUrl}
            position={backgroundPosition}
            onPositionChange={handleBackgroundPositionChange}
          />
        </group>
      )}
      {videoUrl && (
        <group renderOrder={1}>
          <VideoPlane
            videoUrl={videoUrl}
            position={videoPosition}
            onPositionChange={handleVideoPositionChange}
            keyColor={keyColor}
            onColorPick={onColorPick}
            enableColorPick={enableColorPick}
          />
        </group>
      )}
      <OrbitControls 
        enablePan={false} 
        enableZoom={true} 
        enableRotate={false}
        minDistance={10}
        maxDistance={80}
      />
    </>
  );
}

// Main VideoScene component
export default function VideoScene({ videoUrl, backgroundImageUrl, keyColor, onVideoPositionChange, externalVideoPosition, onBackgroundPositionChange, externalBackgroundPosition, onColorPick, enableColorPick }) {
  const [webglError, setWebglError] = useState(false);

  // Allow scene to render even without video, so background image can be selected first

  if (webglError) {
    return (
      <div style={{ 
        width: '100%', 
        height: '100%', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center',
        background: '#000',
        color: '#666'
      }}>
        <div style={{ textAlign: 'center', padding: '20px' }}>
          <p>WebGL is not available. Please check your graphics drivers.</p>
          <button 
            onClick={() => setWebglError(false)}
            style={{
              marginTop: '10px',
              padding: '8px 16px',
              background: '#1e3a8a',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', background: '#000' }}>
      <Canvas
        gl={{ 
          alpha: true, 
          antialias: true,
          preserveDrawingBuffer: false,
          powerPreference: "default",
          failIfMajorPerformanceCaveat: false
        }}
        camera={{ position: [0, 0, 25], fov: 50 }}
        style={{ background: '#000' }}
        onCreated={({ gl, scene }) => {
          // Set clear color to black with full opacity
          gl.setClearColor(0x000000, 1);
          // Explicitly set scene background to black Color object
          // This ensures consistent black background
          scene.background = new THREE.Color(0x000000);
        }}
        onError={(error) => {
          console.error('Canvas error:', error);
          setWebglError(true);
        }}
        dpr={1}
      >
        <SceneContent 
          videoUrl={videoUrl} 
          backgroundImageUrl={backgroundImageUrl}
          keyColor={keyColor}
          onVideoPositionChange={onVideoPositionChange}
          externalVideoPosition={externalVideoPosition}
          onBackgroundPositionChange={onBackgroundPositionChange}
          externalBackgroundPosition={externalBackgroundPosition}
          onColorPick={onColorPick}
          enableColorPick={enableColorPick}
        />
      </Canvas>
    </div>
  );
}
