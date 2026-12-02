import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Edit2, Share2, Plus, Heart, ShoppingBag, Pin, PinOff, FolderPlus, X, Camera, MapPin, Sparkles, Palette, MessageSquare, Check, Layers, Ban } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import Avatar from '../components/Avatar';
import ReportAction from '../components/ReportAction';
import LoadError from '../components/LoadError';
import './Profile.css';
import '../components/PurchaseModal.css';
import '../components/CreatePostModal.css';
import ArtworkCard from '../components/ArtworkCard';
import SalesPanel from '../components/SalesPanel';
import SavedPieces from '../components/SavedPieces';
import CommissionRequestModal from '../components/CommissionRequestModal';
import ReviewsPanel from '../components/ReviewsPanel';
import VerifiedBadge from '../components/VerifiedBadge';
import ProcessGallery from '../components/ProcessGallery';
import BlockModal from '../components/BlockModal';
import '../components/BlockedUsers.css';
import PendingReviews from '../components/PendingReviews';
import CreatePostModal from '../components/CreatePostModal';
import IconTile from '../components/IconTile';
import { formatCompact } from '../utils/formatCount';

function ArtCard({ artwork, isOwn, onTogglePin }) {
  return (
    <ArtworkCard
      artwork={artwork}
      showArtist={false}
      className="profile-art-card-wrap"
      actions={isOwn && onTogglePin ? (
        <button
          type="button"
          className={`pin-toggle-btn ${artwork.pinned ? 'active' : ''}`}
          title={artwork.pinned ? 'Unpin from profile' : 'Pin to profile'}
          aria-label={artwork.pinned ? 'Unpin from profile' : 'Pin to profile'}
          aria-pressed={Boolean(artwork.pinned)}
          onClick={() => onTogglePin(artwork)}
        >
          {artwork.pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </button>
      ) : null}
    />
  );
}

function NewCollectionModal({ artworks, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const toggle = (id) => setSelected(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Give the collection a name'); return; }
    if (selected.length === 0) { setError('Pick at least one artwork'); return; }
    setLoading(true); setError('');
    try {
      const collection = await api.post('/collections', { name: name.trim(), artworkIds: selected });
      onCreated({ ...collection, artworks: artworks.filter(a => selected.includes(a.id)) });
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="purchase-overlay" onClick={onClose}>
      <div className="create-modal-card" onClick={e => e.stopPropagation()}>
        <button className="purchase-close" onClick={onClose}><X size={18} /></button>
        <h3><FolderPlus size={18} /> New collection</h3>
        <form onSubmit={submit} className="post-form">
          {error && <div className="auth-error">{error}</div>}
          <div className="form-group">
            <label>Collection name</label>
            <input placeholder="e.g. Cityscapes, Early work..." value={name} onChange={e => setName(e.target.value)} maxLength={60} />
          </div>
          <div className="form-group">
            <label>Pick artworks ({selected.length} selected)</label>
            <div className="collection-picker">
              {artworks.map(a => (
                <button
                  type="button"
                  key={a.id}
                  className={`collection-pick-item ${selected.includes(a.id) ? 'selected' : ''}`}
                  style={{ background: a.color }}
                  onClick={() => toggle(a.id)}
                >
                  {selected.includes(a.id) && <span className="pick-check"><Check size={14} strokeWidth={3} aria-hidden="true" /></span>}
                </button>
              ))}
            </div>
          </div>
          <button type="submit" className="btn-primary post-submit" disabled={loading}>
            {loading ? 'Creating...' : 'Create collection'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function Profile() {
  const { username } = useParams();
  const { user: me } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [artworks, setArtworks] = useState([]);
  const [showHang, setShowHang] = useState(false);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get('tab') === 'Reviews' ? 'Reviews' : 'All');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [copied, setCopied] = useState(false);

  // Collector-only data (own profile)
  const [saved, setSaved] = useState([]);
  const [orders, setOrders] = useState([]);
  const [collectorTab, setCollectorTab] = useState('Saved');
  const [showCommission, setShowCommission] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [showBlock, setShowBlock] = useState(false);
  const [unblockBusy, setUnblockBusy] = useState(false);

  // Artist-only extras
  const [collections, setCollections] = useState([]);
  const [showNewCollection, setShowNewCollection] = useState(false);

  // Follow state (viewing someone else)
  const [isFollowing, setIsFollowing] = useState(false);
  useEffect(() => { setBlocked(Boolean(profile?.blockedByMe)); }, [profile?.id, profile?.blockedByMe]);

  const handleUnblock = async () => {
    setUnblockBusy(true);
    try {
      await api.delete(`/blocks/${encodeURIComponent(profile.username)}`);
      setBlocked(false);
    } catch (error) {
      console.error('Failed to unblock:', error);
    } finally {
      setUnblockBusy(false);
    }
  };
  const [followBusy, setFollowBusy] = useState(false);

  const isOwn = Boolean(me && (me.username === username || (profile && me.id === profile.id)));
  const isCollector = profile?.accountType === 'collector';

  useEffect(() => {
    if (!username || username === 'undefined') {
      if (me?.username) {
        navigate(`/profile/${me.username}`, { replace: true });
      }
      return;
    }
    setLoading(true);
    setLoadError('');
    api.get(`/users/${username}`)
      .then(data => { setProfile(data); setArtworks(data.artworks || []); })
      .catch(error => {
        if (error.status !== 404) setLoadError(error.message || 'Unable to load this profile.');
        setProfile(null);
      })
      .finally(() => setLoading(false));
  }, [username, me, navigate, refreshKey]);

  useEffect(() => {
    if (isOwn) api.get('/users/me/saved').then(setSaved).catch(() => {});
    if (isOwn && isCollector) api.get('/users/me/orders').then(setOrders).catch(() => {});
  }, [isOwn, isCollector]);

  useEffect(() => {
    if (profile && !isCollector) {
      api.get(`/users/${username}/collections`).then(setCollections).catch(() => {});
    }
  }, [profile, isCollector, username]);

  useEffect(() => {
    if (me && profile && !isOwn) {
      api.get('/users/me/following')
        .then(ids => setIsFollowing(ids.includes(profile.id)))
        .catch(() => {});
    }
  }, [me, profile, isOwn]);

  const handleFollowToggle = async () => {
    if (!me) { navigate('/login'); return; }
    setFollowBusy(true);
    try {
      const data = isFollowing
        ? await api.post(`/users/${username}/unfollow`)
        : await api.post(`/users/${username}/follow`);
      setIsFollowing(data.following);
      setProfile(prev => ({ ...prev, followers: data.followers }));
    } catch {}
    finally { setFollowBusy(false); }
  };

  const handleTogglePin = async (artwork) => {
    try {
      const data = await api.post(`/artworks/${artwork.id}/pin`);
      setArtworks(prev => prev.map(a => ({
        ...a,
        pinned: a.id === artwork.id ? data.pinned : false
      })));
    } catch {}
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/profile/${profile?.username || username}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const field = document.createElement('textarea');
        field.value = url;
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        document.execCommand('copy');
        field.remove();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {}
  };

  if (loading) return (
    <div className="profile-loading container">
      <div className="skeleton" style={{ width: '100%', height: '260px', borderRadius: '16px', marginBottom: '24px' }} />
      <div className="skeleton" style={{ width: '100%', height: '400px', borderRadius: '16px' }} />
    </div>
  );

  if (!profile) {
    if (loadError) {
      return <div className="profile-page page-wrapper"><div className="container profile-container"><LoadError title="Profile couldn’t load" message={loadError} onRetry={() => setRefreshKey(key => key + 1)} /></div></div>;
    }
    return (
      <div className="profile-page page-wrapper">
        <div className="container profile-container">
          <div className="empty-collection card" style={{ padding: '60px 24px', margin: '40px auto', maxWidth: '520px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}><IconTile Icon={Palette} size="lg" tone="soft" /></div>
            <h3 style={{ fontSize: '22px', color: 'var(--navy)', marginBottom: '8px' }}>Artist not found</h3>
            <p style={{ color: 'var(--text-mid)', fontSize: '14px', marginBottom: '24px', lineHeight: '1.6' }}>
              The profile for <strong>@{username || 'unknown'}</strong> could not be found. The server data may have restarted or the username is different.
            </p>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
              {me?.username && (
                <Link to={`/profile/${me.username}`} className="btn-primary">
                  Go to My Profile
                </Link>
              )}
              <Link to="/marketplace" className="btn-outline">
                Browse Marketplace
              </Link>
              <Link to="/feed" className="btn-ghost">
                Explore Feed
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pinnedArtwork = artworks.find(a => a.pinned);
  const filtered = tab === 'All' ? artworks
    : tab === 'For Sale' ? artworks.filter(a => a.status === 'for_sale')
    : tab === 'Sold' ? artworks.filter(a => a.status === 'sold')
    : [];

  const formatNum = formatCompact;

  const statItems = isCollector
    ? (isOwn
        ? [
            { label: 'Following', value: profile.following },
            { label: 'Saved Pieces', value: saved.length },
            { label: 'Demo orders', value: orders.length },
          ]
        : [
            { label: 'Following', value: profile.following },
          ])
    : [
        { label: 'Artworks', value: artworks.length },
        { label: 'Followers', value: formatNum(profile.followers) },
        { label: 'Following', value: profile.following },
        { label: 'Artworks Sold', value: profile.artworksSold },
        ...(profile.ratingCount > 0
          ? [{ label: `${profile.ratingCount} ${profile.ratingCount === 1 ? 'review' : 'reviews'}`, value: `★ ${profile.ratingAverage}` }]
          : []),
      ];

  // Cover mosaic: built from the artist's own artwork colors when available
  const mosaicColors = !isCollector && artworks.length > 0
    ? Array.from({ length: 10 }, (_, i) => artworks[i % artworks.length].color || '#8878E8')
    : null;

  return (
    <div className="profile-page page-wrapper">
      <div className="container profile-container">
        
        {/* ================= 1. LINKEDIN-INSPIRED HERO CARD ================= */}
        <div className="profile-hero-card card">
          {/* Cover Banner */}
          <div
            className="profile-cover"
            style={!mosaicColors ? { background: profile.coverColor || 'linear-gradient(135deg, #5B4BF5 0%, #FF6B9D 100%)' } : undefined}
          >
            {mosaicColors ? (
              <div className="profile-cover-mosaic">
                {mosaicColors.map((c, i) => <div key={i} className="mosaic-tile" style={{ background: c }} />)}
                <div className="mosaic-scrim" />
              </div>
            ) : (
              <div className="cover-shapes">
                <div className="cover-shape cs1" />
                <div className="cover-shape cs2" />
                <div className="cover-shape cs3" />
              </div>
            )}

            {isOwn && (
              <Link to="/settings" className="cover-edit-btn" title="Customize banner & theme in Settings">
                <Camera size={14} />
                <span>Edit cover</span>
              </Link>
            )}
          </div>

          {/* Profile Header Body */}
          <div className="profile-header-body">
            {/* Top row: Overlapping Avatar on left, Action Buttons on right */}
            <div className="profile-avatar-row">
              <div className="profile-avatar-wrapper">
                <Avatar
                  seed={profile.avatarSeed || profile.firstName + profile.lastName}
                  src={profile.avatar}
                  size={128}
                  className="profile-avatar-img"
                />
                {isOwn && (
                  <Link to="/settings" className="avatar-edit-badge" title="Change avatar in settings">
                    <Camera size={15} />
                  </Link>
                )}
              </div>

              <div className="profile-header-actions">
                {isOwn ? (
                  <>
                    <Link to="/settings" className="btn-primary profile-action-btn">
                      <Edit2 size={15} /> Edit profile
                    </Link>
                    {!isCollector && (
                      <Link to="/upload" className="btn-outline profile-action-btn">
                        <Plus size={15} /> Upload piece
                      </Link>
                    )}
                    <button className="btn-ghost profile-action-icon" onClick={handleShare} title="Share profile link" aria-label="Copy profile link">
                      {copied ? <Check size={16} color="#27AE60" /> : <Share2 size={16} />}
                      {copied && <span className="copied-tooltip">Copied!</span>}
                    </button>
                    <ReportAction targetType="user" targetId={profile.username} />
                  </>
                ) : (
                  blocked ? (
                    <>
                      <button className="btn-outline profile-action-btn" onClick={handleUnblock} disabled={unblockBusy}>
                        <Ban size={15} /> {unblockBusy ? 'Unblocking…' : 'Unblock'}
                      </button>
                      <button className="btn-ghost profile-action-icon" onClick={handleShare} title="Share profile link" aria-label="Copy profile link">
                        {copied ? <Check size={16} color="#27AE60" /> : <Share2 size={16} />}
                        {copied && <span className="copied-tooltip">Copied!</span>}
                      </button>
                    </>
                  ) : (
                  <>
                    {!isCollector && <button
                      className={isFollowing ? 'btn-outline profile-action-btn' : 'btn-primary profile-action-btn'}
                      onClick={handleFollowToggle}
                      disabled={followBusy}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>}
                    <button
                      className="btn-outline profile-action-btn"
                      onClick={() => navigate(me ? `/messages/${profile.username}` : '/login')}
                    >
                      <MessageSquare size={15} /> Message
                    </button>
                    {!isCollector && profile.availableFor?.includes('Commissions') && (
                      <button
                        className="btn-outline profile-action-btn"
                        onClick={() => (me ? setShowCommission(true) : navigate('/login'))}
                      >
                        <Palette size={15} /> Commission
                      </button>
                    )}
                    <button className="btn-ghost profile-action-icon" onClick={handleShare} title="Share profile link" aria-label="Copy profile link">
                      {copied ? <Check size={16} color="#27AE60" /> : <Share2 size={16} />}
                      {copied && <span className="copied-tooltip">Copied!</span>}
                    </button>
                    {me && (
                      <>
                        <button className="btn-ghost profile-action-icon" onClick={() => setShowBlock(true)} title="Block this person" aria-label={`Block ${profile.firstName}`}>
                          <Ban size={16} />
                        </button>
                        <ReportAction targetType="user" targetId={profile.username} />
                      </>
                    )}
                  </>
                  )
                )}
              </div>
            </div>

            {/* Profile Identity (Name below avatar, headline, location, tags, stats) */}
            <div className="profile-identity">
              <div className="profile-name-row">
                <h1 className="profile-fullname">{profile.firstName} {profile.lastName}{profile.verified && <VerifiedBadge size={22} />}</h1>
                <span className={`profile-badge-pill ${isCollector ? 'collector-pill' : 'artist-pill'}`}>
                  {isCollector ? <Sparkles size={12} /> : <Palette size={12} />}
                  {isCollector ? 'Explorer' : profile.role || 'Artist'}
                </span>
              </div>

              <div className="profile-headline-row">
                <span className="profile-handle">@{profile.username}</span>
                {profile.location && (
                  <span className="profile-location">
                    <MapPin size={14} /> {profile.location}
                  </span>
                )}
              </div>

              {profile.bio && (
                <p className="profile-headline-bio">{profile.bio}</p>
              )}

              {/* LinkedIn-style Quick Stats Strip */}
              <div className="profile-stats-strip">
                {statItems.map(s => (
                  <div key={s.label} className="stat-strip-item">
                    <span className="stat-strip-val">{s.value}</span>
                    <span className="stat-strip-lbl">{s.label}</span>
                  </div>
                ))}
              </div>

              {/* Tags row */}
              {profile.tags?.length > 0 && (
                <div className="profile-tags-row">
                  {profile.tags.map(t => (
                    <span key={t} className="profile-tag-pill">{t}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {blocked && !isOwn && (
          <div className="profile-blocked-banner" role="status">
            <span>You blocked <strong>@{profile.username}</strong>. They can’t message you, follow you, comment on your work or send you commission requests.</span>
            <button type="button" className="btn-outline" onClick={handleUnblock} disabled={unblockBusy}>{unblockBusy ? 'Unblocking…' : 'Unblock'}</button>
          </div>
        )}

        {/* ================= 2. LOWER CONTENT (2-COLUMN LAYOUT) ================= */}
        <div className="profile-main-grid">
          
          {/* Left Column: Details & Capabilities */}
          <aside className="profile-sidebar-col">
            {/* About Card */}
            {profile.bio && (
              <div className="profile-info-card card">
                <h4 className="info-card-title">About</h4>
                <p className="info-card-text">{profile.bio}</p>
              </div>
            )}

            {/* Tools & Media */}
            {!isCollector && profile.tools?.length > 0 && (
              <div className="profile-info-card card">
                <h4 className="info-card-title">Tools &amp; Mediums</h4>
                <div className="profile-tools-wrap">
                  {profile.tools.map(t => (
                    <span key={t} className="tool-pill">{t}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Available For */}
            {!isCollector && profile.availableFor?.length > 0 && (
              <div className="profile-info-card card">
                <h4 className="info-card-title">Available For</h4>
                <ul className="avail-check-list">
                  {profile.availableFor.map(a => <li key={a}>{a}</li>)}
                </ul>
              </div>
            )}
          </aside>

          {/* Right Column: Main Showcase & Portfolio */}
          <div className="profile-content-col">
            {isCollector ? (
              isOwn ? (
                <>
                  <div className="artwork-section-header">
                    <h3>Collection</h3>
                    <div className="artwork-tabs">
                      {['Saved', 'Demo Orders'].map(t => (
                        <button
                          key={t}
                          className={`art-tab ${collectorTab === t ? 'active' : ''}`}
                          onClick={() => setCollectorTab(t)}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  {isOwn && <PendingReviews />}

                  {collectorTab === 'Saved' ? (
                    <SavedPieces items={saved} onChange={setSaved} />
                  ) : (
                    orders.length > 0 ? (
                      <div className="profile-artworks-grid">
                        {orders.map(o => o.artwork && <ArtCard key={o.id} artwork={{ ...o.artwork, price: o.price }} />)}
                      </div>
                    ) : (
                      <div className="empty-collection card">
                        <ShoppingBag size={32} />
                        <h4>No demo orders yet</h4>
                        <p>Demo orders appear here. No payments are processed in this version.</p>
                        <Link to="/marketplace" className="btn-outline">Explore Marketplace</Link>
                      </div>
                    )
                  )}
                </>
              ) : (
                <div className="empty-collection card">
                  <Sparkles size={32} />
                  <p>{profile.firstName} is here to discover and collect original art.</p>
                </div>
              )
            ) : (
              <>
                {/* Pinned Showcase Piece */}
                {pinnedArtwork && (
                  <div className="pinned-showcase card">
                    <span className="pinned-badge"><Pin size={12} /> Featured Showcase</span>
                    <Link to={`/artwork/${pinnedArtwork.id}`} className="pinned-card">
                      <div className="pinned-thumb" style={{ background: pinnedArtwork.color }}>
                        {pinnedArtwork.imageUrl && (
                          <img src={pinnedArtwork.imageUrl} alt={pinnedArtwork.title} className="profile-thumb-img" />
                        )}
                      </div>
                      <div className="pinned-info">
                        <div>
                          <h4>{pinnedArtwork.title}</h4>
                          <span className="pinned-sub">{pinnedArtwork.medium || pinnedArtwork.category}</span>
                        </div>
                        {pinnedArtwork.status === 'for_sale' && <span className="pinned-price">${pinnedArtwork.price}</span>}
                      </div>
                    </Link>
                    {isOwn && (
                      <button className="btn-outline unpin-btn" onClick={() => handleTogglePin(pinnedArtwork)}>
                        <PinOff size={14} /> Unpin
                      </button>
                    )}
                  </div>
                )}

                {/* Portfolio Navigation Tabs */}
                <div className="artwork-section-header">
                  <h3>Portfolio</h3>
                  <div className="artwork-tabs">
                    {['All', 'For Sale', 'Sold', 'Collections', 'Process', 'Reviews', ...(isOwn ? ['Orders', 'Saved'] : [])].map(t => (
                      <button
                        key={t}
                        className={`art-tab ${tab === t ? 'active' : ''}`}
                        onClick={() => setTab(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                {tab === 'Orders' && isOwn ? (
                  <SalesPanel />
                ) : tab === 'Process' ? (
                  <ProcessGallery artistId={profile.id} isOwner={isOwn} ownArtworks={profile.artworks || []} layout="grid" />
                ) : tab === 'Reviews' ? (
                  <ReviewsPanel username={profile.username} isOwn={isOwn} meId={me?.id} />
                ) : tab === 'Saved' && isOwn ? (
                  <SavedPieces items={saved} onChange={setSaved} />
                ) : tab === 'Collections' ? (
                  <>
                    {isOwn && (
                      <button className="btn-outline new-collection-btn" onClick={() => setShowNewCollection(true)}>
                        <FolderPlus size={16} /> New collection
                      </button>
                    )}
                    {collections.length === 0 ? (
                      <div className="empty-collection card">
                        <Layers size={32} />
                        <h4>No collections yet</h4>
                        <p>{isOwn ? 'Organize your portfolio into curated themed series or exhibitions.' : `${profile.firstName} hasn't published any collections yet.`}</p>
                        {isOwn && (
                          <button className="btn-primary" onClick={() => setShowNewCollection(true)}>
                            <Plus size={16} /> Create your first collection
                          </button>
                        )}
                      </div>
                    ) : (
                      collections.map(c => (
                        <div key={c.id} className="collection-block">
                          <div className="collection-header">
                            <h4>{c.name}</h4>
                            <span className="collection-count">{c.artworks?.length || 0} pieces</span>
                          </div>
                          <div className="profile-artworks-grid">
                            {c.artworks?.map(a => <ArtCard key={a.id} artwork={a} />)}
                          </div>
                        </div>
                      ))
                    )}
                  </>
                ) : (
                  <div className="profile-artworks-grid">
                    {filtered.map(a => (
                      <ArtCard key={a.id} artwork={a} isOwn={isOwn} onTogglePin={handleTogglePin} />
                    ))}
                    {isOwn && (
                      <button type="button" className="add-artwork-card" onClick={() => setShowHang(true)}>
                        <Plus size={28} aria-hidden="true" />
                        <strong>Hang something new</strong>
                        <span>Share what you’re working on</span>
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

      </div>

      {showHang && (
        <CreatePostModal
          onClose={() => setShowHang(false)}
          onPosted={(newArtwork) => {
            setShowHang(false);
            setArtworks(prev => [newArtwork, ...prev]);
          }}
        />
      )}

      {showBlock && (
        <BlockModal
          person={{ username: profile.username, name: `${profile.firstName} ${profile.lastName}`.trim() || profile.username }}
          onClose={() => setShowBlock(false)}
          onBlocked={() => { setBlocked(true); setIsFollowing(false); }}
        />
      )}

      {showCommission && (
        <CommissionRequestModal
          artist={{ id: profile.id, firstName: profile.firstName, username: profile.username }}
          onClose={() => setShowCommission(false)}
        />
      )}

      {showNewCollection && (
        <NewCollectionModal
          artworks={artworks}
          onClose={() => setShowNewCollection(false)}
          onCreated={(c) => { setCollections(prev => [...prev, c]); setShowNewCollection(false); }}
        />
      )}
    </div>
  );
}
