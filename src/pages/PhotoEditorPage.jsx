import { useEffect, useRef, useState, useMemo, lazy, Suspense } from 'react';
import Icon from '../components/Icon.jsx';
import {
  ASPECT_RATIOS,
  FILTER_PRESETS,
  DEFAULT_ADJUSTMENTS,
  SAMPLE_TEMPLATES,
  calculateCropDimensions,
  buildCssFilter,
  aiImageSizeForRatio,
} from '../lib/photoEditor.js';
import { readLocalItems, writeLocalItems } from '../lib/storage.js';
import { enabled } from '../components/DevicePrivacy.jsx';
import { aiApi } from '../lib/api.js';

// Lazy-load Filerobot to avoid bloating the initial bundle
const FilerobotImageEditor = lazy(() => import('react-filerobot-image-editor'));

export default function PhotoEditorPage({ onCompose, onSaveToDrafts, userId }) {
  const [currentImageSrc, setCurrentImageSrc] = useState(SAMPLE_TEMPLATES[0].url);
  const [selectedRatio, setSelectedRatio] = useState('1:1');
  const [activeFilterId, setActiveFilterId] = useState('normal');
  const [adjustments, setAdjustments] = useState(DEFAULT_ADJUSTMENTS);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [watermarkText, setWatermarkText] = useState('');
  const [watermarkPos, setWatermarkPos] = useState('bottom-center');
  const [watermarkStyle, setWatermarkStyle] = useState('pill-dark');
  const [activeTab, setActiveTab] = useState('crop'); // 'crop' | 'filters' | 'adjust' | 'text' | 'gallery' | 'filerobot'
  const [isComparing, setIsComparing] = useState(false);
  const [editorNotice, setEditorNotice] = useState({ type: '', message: '' });
  const [savedPhotos, setSavedPhotos] = useState(() => readLocalItems(`poppy.${userId}.savedPhotos`));
  const [imageMeta, setImageMeta] = useState({ width: 0, height: 0, aspectName: 'Square' });
  const [urlInput, setUrlInput] = useState('');
  const [showUrlDialog, setShowUrlDialog] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiCooldown, setAiCooldown] = useState(0);
  const [aiImage, setAiImage] = useState(null);

  const canvasRef = useRef(null);
  const loadedImageRef = useRef(null);
  const fileInputRef = useRef(null);
  const aiObjectUrlRef = useRef(null);

  // Load image when src changes
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImageRef.current = img;
      setImageMeta({
        width: img.naturalWidth,
        height: img.naturalHeight,
        aspectName: img.naturalWidth === img.naturalHeight ? 'Square' : img.naturalWidth > img.naturalHeight ? 'Landscape' : 'Portrait',
      });
      renderCanvas();
    };
    img.onerror = () => {
      setEditorNotice({ type: 'error', message: 'Could not load the specified image.' });
    };
    img.src = currentImageSrc;
  }, [currentImageSrc]);

  // Re-render canvas whenever editing state changes
  useEffect(() => {
    if (loadedImageRef.current) {
      renderCanvas();
    }
  }, [selectedRatio, adjustments, rotation, flipH, flipV, watermarkText, watermarkPos, watermarkStyle, isComparing]);

  useEffect(() => () => {
    if (aiObjectUrlRef.current) URL.revokeObjectURL(aiObjectUrlRef.current);
  }, []);

  useEffect(() => {
    if (!aiCooldown) return undefined;
    const timer = setInterval(() => setAiCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [aiCooldown]);

  const targetRatioValue = useMemo(() => {
    const item = ASPECT_RATIOS.find((r) => r.id === selectedRatio);
    return item ? item.ratio : null;
  }, [selectedRatio]);

  const aiSize = useMemo(() => aiImageSizeForRatio(selectedRatio), [selectedRatio]);

  const aiPristine = useMemo(() => {
    if (!aiImage?.publicUrl || aiImage.ratio !== selectedRatio) return false;
    if (activeFilterId !== 'normal' || rotation !== 0 || flipH || flipV || watermarkText.trim()) return false;
    return Object.keys(DEFAULT_ADJUSTMENTS).every((key) => adjustments[key] === DEFAULT_ADJUSTMENTS[key]);
  }, [aiImage, selectedRatio, activeFilterId, rotation, flipH, flipV, watermarkText, adjustments]);

  function renderCanvas() {
    const canvas = canvasRef.current;
    const img = loadedImageRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (isComparing) {
      // Render original image without any modifications
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      return;
    }

    const crop = calculateCropDimensions(img.naturalWidth, img.naturalHeight, targetRatioValue);
    const isSideways = rotation === 90 || rotation === 270;
    const outputWidth = isSideways ? crop.height : crop.width;
    const outputHeight = isSideways ? crop.width : crop.height;

    canvas.width = outputWidth;
    canvas.height = outputHeight;
    ctx.clearRect(0, 0, outputWidth, outputHeight);

    // Apply adjustments & filters
    ctx.save();
    try {
      ctx.filter = buildCssFilter(adjustments);
    } catch {
      ctx.filter = 'none';
    }

    // Transformations
    ctx.translate(outputWidth / 2, outputHeight / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);

    // Draw source cropped to center
    ctx.drawImage(
      img,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      -crop.width / 2,
      -crop.height / 2,
      crop.width,
      crop.height
    );
    ctx.restore();

    // Draw Watermark / Text overlay if specified
    if (watermarkText.trim()) {
      drawWatermark(ctx, outputWidth, outputHeight, watermarkText.trim(), watermarkPos, watermarkStyle);
    }
  }

  function drawWatermark(ctx, width, height, text, position, style) {
    ctx.save();
    const fontSize = Math.max(18, Math.round(Math.min(width, height) * 0.038));
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;

    const paddingX = Math.round(fontSize * 0.8);
    const paddingY = Math.round(fontSize * 0.45);
    const textMetrics = ctx.measureText(text);
    const textWidth = textMetrics.width;
    const textHeight = fontSize;
    const boxWidth = textWidth + paddingX * 2;
    const boxHeight = textHeight + paddingY * 2;
    const margin = Math.max(20, Math.round(Math.min(width, height) * 0.04));

    let boxX = margin;
    let boxY = height - boxHeight - margin;

    if (position === 'bottom-center') {
      boxX = (width - boxWidth) / 2;
      boxY = height - boxHeight - margin;
    } else if (position === 'bottom-left') {
      boxX = margin;
      boxY = height - boxHeight - margin;
    } else if (position === 'bottom-right') {
      boxX = width - boxWidth - margin;
      boxY = height - boxHeight - margin;
    } else if (position === 'top-center') {
      boxX = (width - boxWidth) / 2;
      boxY = margin;
    } else if (position === 'center') {
      boxX = (width - boxWidth) / 2;
      boxY = (height - boxHeight) / 2;
    }

    if (style === 'pill-dark') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      roundRect(ctx, boxX, boxY, boxWidth, boxHeight, boxHeight / 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, boxX + paddingX, boxY + boxHeight - paddingY - 3);
    } else if (style === 'pill-light') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      roundRect(ctx, boxX, boxY, boxWidth, boxHeight, boxHeight / 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillText(text, boxX + paddingX, boxY + boxHeight - paddingY - 3);
    } else {
      // clean shadow without background
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, boxX + paddingX, boxY + boxHeight - paddingY - 3);
    }

    ctx.restore();
  }

  function roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  function handleFilterSelect(preset) {
    setActiveFilterId(preset.id);
    setAdjustments({ ...DEFAULT_ADJUSTMENTS, ...preset.adjustments });
    setEditorNotice({ type: 'success', message: `Applied ${preset.label} filter.` });
  }

  function handleAdjustmentChange(key, value) {
    setActiveFilterId('custom');
    setAdjustments((prev) => ({ ...prev, [key]: Number(value) }));
  }

  function resetEdits() {
    setActiveFilterId('normal');
    setAdjustments(DEFAULT_ADJUSTMENTS);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setWatermarkText('');
  }

  function resetAll() {
    setSelectedRatio('1:1');
    resetEdits();
    setEditorNotice({ type: 'success', message: 'Reset all edits to original values.' });
  }

  function handleRotateCW() {
    setRotation((r) => (r + 90) % 360);
  }

  function handleRotateCCW() {
    setRotation((r) => (r + 270) % 360);
  }

  function handleFlipH() {
    setFlipH((f) => !f);
  }

  function handleFlipV() {
    setFlipV((f) => !f);
  }

  function handleFileUpload(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setEditorNotice({ type: 'error', message: 'Please select an image file (PNG, JPG, WEBP, or SVG).' });
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      setCurrentImageSrc(e.target.result);
      setAiImage(null);
      resetAll();
      setEditorNotice({ type: 'success', message: `Loaded ${file.name}` });
    };
    reader.readAsDataURL(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  }

  function handleLoadUrl() {
    if (!urlInput.trim()) return;
    try {
      new URL(urlInput.trim());
      setCurrentImageSrc(urlInput.trim());
      setAiImage(null);
      setShowUrlDialog(false);
      setUrlInput('');
      resetAll();
      setEditorNotice({ type: 'success', message: 'Image loaded from URL.' });
    } catch {
      setEditorNotice({ type: 'error', message: 'Please enter a valid HTTP/HTTPS URL.' });
    }
  }

  async function generateAiImage(event) {
    event.preventDefault();
    if (!enabled(userId, 'ai')) return;
    const prompt = aiPrompt.trim();
    if (prompt.length < 3) {
      setAiError('Describe the image with at least a few words.');
      return;
    }
    setAiBusy(true);
    setAiError('');
    try {
      const result = await aiApi.image({
        prompt,
        width: aiSize.width,
        height: aiSize.height,
      });
      const objectUrl = URL.createObjectURL(result.blob);
      if (aiObjectUrlRef.current) URL.revokeObjectURL(aiObjectUrlRef.current);
      aiObjectUrlRef.current = objectUrl;
      setCurrentImageSrc(objectUrl);
      setAiImage({
        prompt,
        publicUrl: result.publicUrl,
        seed: result.seed,
        ratio: selectedRatio,
        width: result.width || aiSize.width,
        height: result.height || aiSize.height,
      });
      setAiCooldown(45);
      resetEdits();
      setEditorNotice({
        type: 'success',
        message: 'Pollinations image generated. Crop or filter it, or use the public URL in a post.',
      });
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Pollinations could not generate this image.');
      if (error?.code === 'pollinations_rate_limited' && Number(error.retryAfter) > 0) {
        setAiCooldown(Number(error.retryAfter));
      }
    } finally {
      setAiBusy(false);
    }
  }

  async function copyAiPublicUrl() {
    if (!aiImage?.publicUrl) return;
    try {
      await navigator.clipboard.writeText(aiImage.publicUrl);
      setEditorNotice({ type: 'success', message: 'Public Pollinations image URL copied.' });
    } catch {
      setEditorNotice({ type: 'error', message: 'Could not copy the URL. Select it manually instead.' });
    }
  }

  function useAiPublicUrlInPost() {
    if (!aiImage?.publicUrl || !onCompose) return;
    onCompose({
      imageUrl: aiImage.publicUrl,
      text: watermarkText.trim() ? `${watermarkText.trim()}\n\n` : '',
    });
  }

  function downloadImage(format = 'image/png') {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const extension = format === 'image/jpeg' ? 'jpg' : 'png';
    const dataUrl = canvas.toDataURL(format, 0.94);
    const link = document.createElement('a');
    link.download = `poppy-photo-${Date.now()}.${extension}`;
    link.href = dataUrl;
    link.click();
    setEditorNotice({ type: 'success', message: `Saved image as ${link.download}` });
  }

  async function copyImageToClipboard() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          setEditorNotice({ type: 'error', message: 'Could not generate image blob.' });
          return;
        }
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setEditorNotice({ type: 'success', message: 'Image copied to clipboard!' });
      }, 'image/png');
    } catch (err) {
      setEditorNotice({ type: 'error', message: 'Clipboard write failed. Use download instead.' });
    }
  }

  function saveToGallery() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png', 0.88);
    const item = {
      id: `photo-${Date.now()}`,
      title: watermarkText.trim() || `Studio Edit · ${selectedRatio}`,
      url: dataUrl,
      ratio: selectedRatio,
      createdAt: new Date().toISOString(),
    };
    const updated = [item, ...savedPhotos.slice(0, 19)];
    if (!writeLocalItems(`poppy.${userId}.savedPhotos`, updated)) {
      setEditorNotice({ type: 'error', message: 'Browser storage is full or unavailable. Download your photo to keep it.' });
      return;
    }
    setSavedPhotos(updated);
    setEditorNotice({ type: 'success', message: 'Saved photo to your Poppy Studio library.' });
  }

  function deleteFromGallery(id) {
    const updated = savedPhotos.filter((p) => p.id !== id);
    if (!writeLocalItems(`poppy.${userId}.savedPhotos`, updated)) {
      setEditorNotice({ type: 'error', message: 'Browser storage is full or unavailable. Download your photo to keep it.' });
      return;
    }
    setSavedPhotos(updated);
    setEditorNotice({ type: 'success', message: 'Removed photo from library.' });
  }

  function useInPost(customUrl) {
    const canvas = canvasRef.current;
    const url = customUrl || (aiPristine ? aiImage.publicUrl : canvas ? canvas.toDataURL('image/png', 0.92) : currentImageSrc);
    if (onCompose) {
      onCompose({
        imageUrl: url,
        text: watermarkText.trim() ? `${watermarkText.trim()}\n\n` : '',
      });
    }
  }

  return (
    <div className="page-stack photo-editor-page">
      <section className="page-heading-row">
        <div>
          <p className="eyebrow">Creative Studio</p>
          <h1 id="page-title" tabIndex="-1">Photo editor & studio</h1>
          <p className="page-subtitle">Crop to social formats, adjust tone, apply visual filters, and prep photos for your posts.</p>
        </div>
        <div className="heading-actions-row">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => handleFileUpload(e.target.files[0])}
          />
          <button
            className="button button--quiet"
            type="button"
            onClick={() => fileInputRef.current?.click()}
          >
            <Icon name="upload" size={17} />Upload photo
          </button>
          <button
            className="button button--quiet"
            type="button"
            onClick={() => setShowUrlDialog((v) => !v)}
          >
            <Icon name="link" size={17} />From URL
          </button>
          <button
            className="button button--primary"
            type="button"
            onClick={() => useInPost()}
          >
            <Icon name="pencil" size={17} />Create post with photo
          </button>
        </div>
      </section>

      {showUrlDialog && (
        <div className="panel editor-url-bar" role="region" aria-label="Load image from URL">
          <div className="field-group">
            <label htmlFor="image-url-input">Web Image URL</label>
            <div className="input-with-icon">
              <Icon name="link" size={18} />
              <input
                id="image-url-input"
                type="url"
                placeholder="https://images.unsplash.com/photo-..."
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLoadUrl()}
              />
              <button className="button button--primary button--small" type="button" onClick={handleLoadUrl}>
                Load
              </button>
              <button className="button button--quiet button--small" type="button" onClick={() => setShowUrlDialog(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {editorNotice.message && (
        <div className={`notice notice--${editorNotice.type === 'error' ? 'warning' : 'success'}`} role="status">
          <span className="notice__icon">
            <Icon name={editorNotice.type === 'error' ? 'close' : 'check'} size={18} />
          </span>
          <div>
            <strong>{editorNotice.type === 'error' ? 'Notice' : 'Success'}</strong>
            <p>{editorNotice.message}</p>
          </div>
        </div>
      )}

      <div className="photo-editor-workspace">
        {/* Main Canvas Viewport */}
        <section
          className={`panel photo-viewport ${isDragOver ? 'photo-viewport--drag' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          aria-label="Image preview area"
        >
          <div className="viewport-toolbar">
            <div className="viewport-meta">
              <span className="badge badge--neutral">
                <Icon name="image" size={14} />
                {imageMeta.width} × {imageMeta.height} px
              </span>
              <span className="badge badge--scheduled">
                {selectedRatio === 'original' ? 'Original aspect' : `${selectedRatio} crop`}
              </span>
              {rotation !== 0 && (
                <span className="badge badge--neutral">
                  <Icon name="rotate" size={14} /> {rotation}°
                </span>
              )}
            </div>
            <div className="viewport-actions">
              <button
                className="button button--quiet button--small"
                type="button"
                onMouseDown={() => setIsComparing(true)}
                onMouseUp={() => setIsComparing(false)}
                onMouseLeave={() => setIsComparing(false)}
                onTouchStart={() => setIsComparing(true)}
                onTouchEnd={() => setIsComparing(false)}
                title="Hold to preview unedited original image"
              >
                <Icon name="refresh" size={15} /> Hold for original
              </button>
              <button
                className="button button--quiet button--small"
                type="button"
                onClick={resetAll}
                title="Reset all adjustments"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="canvas-wrapper">
            <canvas ref={canvasRef} className="editor-canvas" tabIndex="0" aria-label="Visual canvas" />
          </div>

          <div className="viewport-footer">
            <span className="footnote">
              Drop any picture onto the canvas to replace.
            </span>
            <div className="viewport-quick-templates">
              <span>Samples:</span>
              {SAMPLE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="template-pill"
                  onClick={() => {
                    setCurrentImageSrc(tpl.url);
                    setAiImage(null);
                    resetAll();
                  }}
                  title={tpl.desc}
                >
                  {tpl.title}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Editing Controls Sidebar */}
        <aside className="panel photo-controls" aria-label="Photo editing tools">
          <nav className="editor-tab-nav" aria-label="Tool category">
            <button
              type="button"
              className={`editor-tab${activeTab === 'crop' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('crop')}
            >
              <Icon name="crop" size={17} /> Format
            </button>
            <button
              type="button"
              className={`editor-tab${activeTab === 'ai' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('ai')}
            >
              <Icon name="spark" size={17} /> AI
            </button>
            <button
              type="button"
              className={`editor-tab${activeTab === 'filters' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('filters')}
            >
              <Icon name="wand" size={17} /> Filters
            </button>
            <button
              type="button"
              className={`editor-tab${activeTab === 'adjust' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('adjust')}
            >
              <Icon name="sliders" size={17} /> Tone
            </button>
            <button
              type="button"
              className={`editor-tab${activeTab === 'text' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('text')}
            >
              <Icon name="type" size={17} /> Text
            </button>
            <button
              type="button"
              className={`editor-tab${activeTab === 'gallery' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('gallery')}
            >
              <Icon name="image" size={17} /> Library ({savedPhotos.length})
            </button>
            <button
              type="button"
              className={`editor-tab${activeTab === 'filerobot' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('filerobot')}
            >
              <Icon name="edit" size={17} /> Filerobot
            </button>
          </nav>

          <div className="tab-panel">
            {/* CROP & ORIENTATION TAB */}
            {activeTab === 'crop' && (
              <div className="control-section">
                <h2 className="section-title">Aspect ratio presets</h2>
                <p className="field-hint">Optimized for platform feeds, reels and carousels.</p>
                <div className="aspect-ratio-grid">
                  {ASPECT_RATIOS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`ratio-card${selectedRatio === item.id ? ' ratio-card--active' : ''}`}
                      onClick={() => setSelectedRatio(item.id)}
                    >
                      <strong className="ratio-title">{item.label}</strong>
                      <span className="ratio-desc">{item.desc}</span>
                    </button>
                  ))}
                </div>

                <div className="transform-row">
                  <span className="transform-label">Orientation & Flip</span>
                  <div className="transform-buttons">
                    <button className="button button--quiet button--small" type="button" onClick={handleRotateCCW} title="Rotate 90° CCW">
                      <Icon name="rotate" size={16} /> -90°
                    </button>
                    <button className="button button--quiet button--small" type="button" onClick={handleRotateCW} title="Rotate 90° CW">
                      <Icon name="rotate" size={16} /> +90°
                    </button>
                    <button className={`button button--quiet button--small${flipH ? ' button--active' : ''}`} type="button" onClick={handleFlipH} title="Flip Horizontally">
                      <Icon name="flip" size={16} /> Flip H
                    </button>
                    <button className={`button button--quiet button--small${flipV ? ' button--active' : ''}`} type="button" onClick={handleFlipV} title="Flip Vertically">
                      <Icon name="flip" size={16} /> Flip V
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* AI GENERATION TAB */}
            {activeTab === 'ai' && (
              <div className="control-section ai-panel">
                <div className="ai-panel__heading">
                  <div>
                    <h2 className="section-title">Generate with Pollinations</h2>
                    <p className="field-hint">Describe a visual and AI will create it for this post.</p>
                  </div>
                  <span className="badge badge--scheduled">Pollinations.ai</span>
                </div>

                <form className="ai-form" onSubmit={generateAiImage}>
                  <p>{enabled(userId, "ai") ? "Pollinations includes your prompt in the image URL. Avoid private details." : "AI is off in Settings."}</p>
                  <div className="field-group">
                    <label htmlFor="ai-image-prompt">Image prompt</label>
                    <textarea
                      id="ai-image-prompt"
                      rows="4"
                      maxLength={800}
                      value={aiPrompt}
                      onChange={(event) => setAiPrompt(event.target.value)}
                      placeholder="A sunlit desk with a notebook, coffee and a plant, soft editorial photography"
                      disabled={aiBusy}
                    />
                    <div className="field-meta"><span>Name the subject, light and mood.</span><span>{aiPrompt.length} / 800</span></div>
                  </div>
                  <p className="field-hint">Output: {aiSize.width} × {aiSize.height} px for the {selectedRatio === 'original' ? 'original' : selectedRatio} format. Change it in the Format tab.</p>
                  {aiError && <p className="ai-error" role="alert">{aiError}</p>}
                  <button className="button button--primary" type="submit" disabled={!enabled(userId, 'ai') || aiBusy || aiCooldown > 0 || aiPrompt.trim().length < 3}>
                    <Icon name={aiBusy ? 'clock' : 'spark'} size={17} />
                    {aiBusy ? 'Generating image…' : aiCooldown > 0 ? `Wait ${aiCooldown}s` : 'Generate image'}
                  </button>
                </form>

                {aiImage && (
                  <div className="ai-result">
                    <div className="ai-result__meta">
                      <span className="badge badge--neutral">Seed {aiImage.seed}</span>
                      <span className="badge badge--neutral">{aiImage.width} × {aiImage.height} px</span>
                    </div>
                    <div className="field-group">
                      <label htmlFor="ai-public-url">Public HTTPS URL</label>
                      <input id="ai-public-url" type="url" readOnly value={aiImage.publicUrl} onFocus={(event) => event.target.select()} />
                      <span className="field-hint">This URL is publicly reachable, so platforms can attach the original AI image.</span>
                    </div>
                    <div className="ai-result__actions">
                      <button className="button button--quiet button--small" type="button" onClick={copyAiPublicUrl}><Icon name="link" size={15} />Copy URL</button>
                      <button className="button button--primary button--small" type="button" onClick={useAiPublicUrlInPost}><Icon name="pencil" size={15} />Use in post</button>
                    </div>
                    <p className="field-hint">Crop, filter and watermark edits stay on this device. With no edits, "Create post with photo" uses the public URL; edited copies save as a local draft.</p>
                  </div>
                )}

                <p className="ai-footnote"><Icon name="clock" size={14} />Optional external service. Prompts are sent to pollinations.ai; availability and usage limits depend on the provider.</p>
              </div>
            )}

            {/* FILTERS TAB */}
            {activeTab === 'filters' && (
              <div className="control-section">
                <h2 className="section-title">Preset looks</h2>
                <p className="field-hint">One-click color grading curated for professional feeds.</p>
                <div className="filter-presets-grid">
                  {FILTER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`filter-card${activeFilterId === preset.id ? ' filter-card--active' : ''}`}
                      onClick={() => handleFilterSelect(preset)}
                    >
                      <div className="filter-preview-box" data-filter={preset.id} />
                      <div className="filter-info">
                        <strong>{preset.label}</strong>
                        <small>{preset.desc}</small>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ADJUSTMENTS TAB */}
            {activeTab === 'adjust' && (
              <div className="control-section">
                <h2 className="section-title">Fine-tune tone & color</h2>
                <div className="slider-stack">
                  <div className="slider-item">
                    <div className="slider-header">
                      <label htmlFor="adj-brightness">Brightness</label>
                      <span>{adjustments.brightness}%</span>
                    </div>
                    <input
                      id="adj-brightness"
                      type="range"
                      min="50"
                      max="150"
                      value={adjustments.brightness}
                      onChange={(e) => handleAdjustmentChange('brightness', e.target.value)}
                    />
                  </div>

                  <div className="slider-item">
                    <div className="slider-header">
                      <label htmlFor="adj-contrast">Contrast</label>
                      <span>{adjustments.contrast}%</span>
                    </div>
                    <input
                      id="adj-contrast"
                      type="range"
                      min="50"
                      max="160"
                      value={adjustments.contrast}
                      onChange={(e) => handleAdjustmentChange('contrast', e.target.value)}
                    />
                  </div>

                  <div className="slider-item">
                    <div className="slider-header">
                      <label htmlFor="adj-saturation">Saturation</label>
                      <span>{adjustments.saturation}%</span>
                    </div>
                    <input
                      id="adj-saturation"
                      type="range"
                      min="0"
                      max="200"
                      value={adjustments.saturation}
                      onChange={(e) => handleAdjustmentChange('saturation', e.target.value)}
                    />
                  </div>

                  <div className="slider-item">
                    <div className="slider-header">
                      <label htmlFor="adj-warmth">Warmth / Tint</label>
                      <span>{adjustments.warmth > 0 ? `+${adjustments.warmth}` : adjustments.warmth}</span>
                    </div>
                    <input
                      id="adj-warmth"
                      type="range"
                      min="-50"
                      max="50"
                      value={adjustments.warmth}
                      onChange={(e) => handleAdjustmentChange('warmth', e.target.value)}
                    />
                  </div>

                  <div className="slider-item">
                    <div className="slider-header">
                      <label htmlFor="adj-blur">Soft blur</label>
                      <span>{adjustments.blur}px</span>
                    </div>
                    <input
                      id="adj-blur"
                      type="range"
                      min="0"
                      max="12"
                      value={adjustments.blur}
                      onChange={(e) => handleAdjustmentChange('blur', e.target.value)}
                    />
                  </div>

                  <div className="slider-item">
                    <div className="slider-header">
                      <label htmlFor="adj-sepia">Sepia fade</label>
                      <span>{adjustments.sepia}%</span>
                    </div>
                    <input
                      id="adj-sepia"
                      type="range"
                      min="0"
                      max="100"
                      value={adjustments.sepia}
                      onChange={(e) => handleAdjustmentChange('sepia', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TEXT WATERMARK TAB */}
            {activeTab === 'text' && (
              <div className="control-section">
                <h2 className="section-title">Brand watermark & caption</h2>
                <p className="field-hint">Add your handle, title, or announcement badge directly onto the export.</p>

                <div className="field-group">
                  <label htmlFor="watermark-input">Overlay text</label>
                  <input
                    id="watermark-input"
                    type="text"
                    placeholder="e.g. @poppystudio or Summer Collection"
                    value={watermarkText}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    maxLength={60}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="watermark-pos-select">Position</label>
                  <select
                    id="watermark-pos-select"
                    value={watermarkPos}
                    onChange={(e) => setWatermarkPos(e.target.value)}
                  >
                    <option value="bottom-center">Bottom Center</option>
                    <option value="bottom-left">Bottom Left</option>
                    <option value="bottom-right">Bottom Right</option>
                    <option value="top-center">Top Center</option>
                    <option value="center">Center</option>
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="watermark-style-select">Badge style</label>
                  <select
                    id="watermark-style-select"
                    value={watermarkStyle}
                    onChange={(e) => setWatermarkStyle(e.target.value)}
                  >
                    <option value="pill-dark">Dark frosted pill with white text</option>
                    <option value="pill-light">Light frosted pill with dark text</option>
                    <option value="clean-shadow">Text only with soft drop shadow</option>
                  </select>
                </div>
              </div>
            )}

            {/* STUDIO GALLERY TAB */}
            {activeTab === 'gallery' && (
              <div className="control-section">
                <div className="gallery-header-row">
                  <div>
                    <h2 className="section-title">Saved studio photos</h2>
                    <p className="field-hint">Your saved visuals stored locally in Poppy.</p>
                  </div>
                  <button className="button button--quiet button--small" type="button" onClick={saveToGallery}>
                    Save current
                  </button>
                </div>

                {savedPhotos.length === 0 ? (
                  <div className="empty-gallery">
                    <Icon name="image" size={32} />
                    <p>No saved photos yet.</p>
                    <small>Click "Save current" or "Save" below to keep copies here.</small>
                  </div>
                ) : (
                  <div className="gallery-grid">
                    {savedPhotos.map((item) => (
                      <div key={item.id} className="gallery-card">
                        <img src={item.url} alt={item.title} className="gallery-thumb" />
                        <div className="gallery-card-body">
                          <strong>{item.title}</strong>
                          <span className="gallery-card-meta">{item.ratio}</span>
                          <div className="gallery-card-actions">
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => {
                                setCurrentImageSrc(item.url);
                                setAiImage(null);
                                resetAll();
                                setEditorNotice({ type: 'success', message: 'Loaded image from gallery.' });
                              }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => useInPost(item.url)}
                            >
                              Use in post
                            </button>
                            <button
                              type="button"
                              className="text-button text-button--danger"
                              onClick={() => deleteFromGallery(item.id)}
                            >
                              <Icon name="trash" size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* FILEROBOT EDITOR TAB */}
            {activeTab === 'filerobot' && (
              <div className="filerobot-container">
                <div className="filerobot-header">
                  <h3 className="filerobot-title">Advanced Image Editor</h3>
                  <button
                    className="button button--quiet button--small"
                    type="button"
                    onClick={() => setActiveTab('crop')}
                    title="Exit Filerobot, go back to Format tools"
                  >
                    <Icon name="close" size={14} /> Close
                  </button>
                </div>
                <Suspense fallback={
                  <div className="panel">
                    <p className="field-hint">Loading Filerobot editor...</p>
                  </div>
                }>
                  <FilerobotImageEditor
                    source={currentImageSrc}
                    onSave={(editedImageObject) => {
                      if (editedImageObject?.imageBase64) {
                        setCurrentImageSrc(editedImageObject.imageBase64);
                        setAiImage(null);
                        resetEdits();
                        setEditorNotice({ type: 'success', message: 'Image edited in Filerobot. Use Save below to export.' });
                      }
                      setActiveTab('crop');
                    }}
                    onClose={() => {
                      setActiveTab('crop');
                    }}
                    useBackendTranslations={false}
                    defaultSavedImageName="poppy-photo"
                    defaultSavedImageType="png"
                    defaultToolbarLocation="left"
                    theme={{
                      current: 'light',
                      typography: { fontFamily: 'system-ui, -apple-system, sans-serif' },
                      colors: {},
                    }}
                    tabsOptions={[
                      { label: 'Adjust', key: 'adjust' },
                      { label: 'Annotate', key: 'annotate' },
                      { label: 'Watermark', key: 'watermark' },
                      { label: 'Filters', key: 'filter' },
                      { label: 'Resize', key: 'resize' },
                      { label: 'Crop', key: 'crop' },
                    ]}
                  />
                </Suspense>
              </div>
            )}
          </div>

          {/* Export Action Bar */}
          <div className="editor-export-bar">
            <button
              className="button button--primary button--full"
              type="button"
              onClick={() => useInPost()}
            >
              <Icon name="pencil" size={17} /> Create post with this photo
            </button>
            <div className="export-button-group">
              <button
                className="button button--quiet"
                type="button"
                onClick={() => downloadImage('image/png')}
                title="Download high-res PNG"
              >
                <Icon name="download" size={16} /> PNG
              </button>
              <button
                className="button button--quiet"
                type="button"
                onClick={() => downloadImage('image/jpeg')}
                title="Download JPG"
              >
                <Icon name="download" size={16} /> JPG
              </button>
              <button
                className="button button--quiet"
                type="button"
                onClick={copyImageToClipboard}
                title="Copy to clipboard"
              >
                <Icon name="copy" size={16} /> Copy
              </button>
              <button
                className="button button--quiet"
                type="button"
                onClick={saveToGallery}
                title="Save to local Poppy Studio library"
              >
                Save
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}