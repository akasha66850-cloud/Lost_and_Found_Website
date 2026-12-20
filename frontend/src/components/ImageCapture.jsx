import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Upload, RefreshCw, Trash2, Check, RotateCcw } from 'lucide-react';
import { Button, Modal } from './ui';
import './ImageCapture.css';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE_BYTES = 2 * 1024 * 1024; // Matches server Multer 2 MB limit
const MAX_DIMENSION = 1600;

export default function ImageCapture({
  file,
  existingUrl,
  removeExisting,
  onFileSelect,
  onRemove,
  label = 'Photo (optional)',
}) {
  const fileInputRef = useRef(null);
  const mobileCaptureRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [previewUrl, setPreviewUrl] = useState(null);
  const [error, setError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Camera modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [capturedUrl, setCapturedUrl] = useState(null);

  // Preview URL lifecycle for selected/captured file
  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Revoke temporary captured preview URL
  useEffect(() => {
    return () => {
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    };
  }, [capturedUrl]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Always stop stream on unmount
  useEffect(() => {
    return () => stopStream();
  }, [stopStream]);

  const validateAndAcceptFile = useCallback(
    (candidate) => {
      if (!candidate) return;
      setError('');
      if (!ALLOWED_TYPES.includes(candidate.type)) {
        setError('Only JPG, PNG, or WEBP images are allowed.');
        return;
      }
      if (candidate.size > MAX_SIZE_BYTES) {
        setError('Image must be 2 MB or smaller.');
        return;
      }
      onFileSelect?.(candidate);
    },
    [onFileSelect]
  );

  const startCamera = useCallback(
    async (mode) => {
      stopStream();
      setError('');
      setCameraLoading(true);

      if (!window.isSecureContext) {
        setCameraLoading(false);
        setCameraOpen(false);
        setError('Camera requires HTTPS or localhost. Please upload an image instead.');
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraLoading(false);
        setCameraOpen(false);
        setError('Camera is not supported in this browser. Please upload an image instead.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        if (navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoCount = devices.filter((d) => d.kind === 'videoinput').length;
          setHasMultipleCameras(videoCount > 1);
        }
      } catch (err) {
        stopStream();
        setCameraOpen(false);
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setError('Camera permission denied. Please allow camera access or upload an image.');
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setError('No camera found on this device. You can upload an image instead.');
        } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
          setError('Camera is currently in use by another application. Please upload an image.');
        } else {
          setError('Unable to access camera. Please upload an image instead.');
        }
      } finally {
        setCameraLoading(false);
      }
    },
    [stopStream]
  );

  const openCameraModal = () => {
    setCapturedBlob(null);
    if (capturedUrl) {
      URL.revokeObjectURL(capturedUrl);
      setCapturedUrl(null);
    }
    setCameraOpen(true);
    startCamera(facingMode);
  };

  const closeCameraModal = () => {
    stopStream();
    setCameraOpen(false);
    setCapturedBlob(null);
    if (capturedUrl) {
      URL.revokeObjectURL(capturedUrl);
      setCapturedUrl(null);
    }
  };

  const handleSwitchCamera = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    startCamera(nextMode);
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > height && width > MAX_DIMENSION) {
      height = Math.round((height * MAX_DIMENSION) / width);
      width = MAX_DIMENSION;
    } else if (height >= width && height > MAX_DIMENSION) {
      width = Math.round((width * MAX_DIMENSION) / height);
      height = MAX_DIMENSION;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, width, height);

    // Stop camera tracks immediately after capture
    stopStream();

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Failed to capture photo. Please try again.');
          closeCameraModal();
          return;
        }
        if (blob.size > MAX_SIZE_BYTES) {
          setError('Captured photo exceeded 2 MB. Please retake or upload a smaller image.');
          closeCameraModal();
          return;
        }
        setCapturedBlob(blob);
        setCapturedUrl(URL.createObjectURL(blob));
      },
      'image/jpeg',
      0.85
    );
  };

  const handleRetake = () => {
    setCapturedBlob(null);
    if (capturedUrl) {
      URL.revokeObjectURL(capturedUrl);
      setCapturedUrl(null);
    }
    startCamera(facingMode);
  };

  const handleUsePhoto = () => {
    if (!capturedBlob) return;
    const capturedFile = new File([capturedBlob], `captured-item-${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    validateAndAcceptFile(capturedFile);
    closeCameraModal();
  };

  const activePreview = previewUrl || (!removeExisting ? existingUrl : null);

  return (
    <div className="imgcap-wrap">
      <span className="ui-label">{label}</span>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          validateAndAcceptFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <input
        ref={mobileCaptureRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          validateAndAcceptFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {activePreview ? (
        <div className="imgcap-preview-box">
          <img src={activePreview} alt="Item preview" className="imgcap-preview-img" />
          <div className="imgcap-preview-bar">
            <span className="imgcap-preview-meta">
              {file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : 'Current uploaded image'}
            </span>
            <div className="imgcap-preview-actions">
              <Button variant="secondary" size="sm" onClick={openCameraModal}>
                <Camera size={14} /> Retake
              </Button>
              <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
                <Upload size={14} /> Replace
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  setError('');
                  onRemove?.();
                }}
              >
                <Trash2 size={14} /> Remove
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="imgcap-options">
          <button type="button" className="imgcap-card-btn" onClick={openCameraModal}>
            <div className="imgcap-icon-circle">
              <Camera size={20} />
            </div>
            <span className="imgcap-title">Take photo</span>
            <span className="imgcap-sub">Use device camera (auto-resized)</span>
          </button>

          <div
            role="button"
            tabIndex={0}
            className={`imgcap-dropzone ${isDragging ? 'is-dragging' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              validateAndAcceptFile(e.dataTransfer.files?.[0]);
            }}
          >
            <div className="imgcap-icon-circle">
              <Upload size={20} />
            </div>
            <span className="imgcap-title">Upload image</span>
            <span className="imgcap-sub">Drag &amp; drop or browse (JPG, PNG, WEBP, max 2 MB)</span>
          </div>
        </div>
      )}

      {!activePreview ? (
        <div className="imgcap-mobile-capture">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => mobileCaptureRef.current?.click()}
          >
            <Camera size={14} /> Native mobile camera fallback
          </Button>
        </div>
      ) : null}

      {error ? <p className="ui-field-error" role="alert">{error}</p> : null}

      <Modal open={cameraOpen} onClose={closeCameraModal} title="Take item photo">
        <div className="imgcap-camera-stage">
          {capturedUrl ? (
            <img src={capturedUrl} alt="Captured preview" className="imgcap-captured-preview" />
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="imgcap-video"
            />
          )}
        </div>

        <div className="imgcap-camera-actions">
          {capturedUrl ? (
            <>
              <Button variant="secondary" onClick={handleRetake}>
                <RotateCcw size={16} /> Retake
              </Button>
              <Button variant="primary" onClick={handleUsePhoto}>
                <Check size={16} /> Use photo
              </Button>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="secondary" onClick={closeCameraModal}>
                  Cancel
                </Button>
                {hasMultipleCameras ? (
                  <Button variant="secondary" onClick={handleSwitchCamera} disabled={cameraLoading}>
                    <RefreshCw size={16} /> Switch camera
                  </Button>
                ) : null}
              </div>
              <Button variant="primary" onClick={handleCaptureFrame} disabled={cameraLoading}>
                <Camera size={16} /> {cameraLoading ? 'Starting camera...' : 'Capture'}
              </Button>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}