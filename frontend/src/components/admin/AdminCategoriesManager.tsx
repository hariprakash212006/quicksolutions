import React, { useState, useMemo, useEffect } from 'react';
import axios from 'axios';
import {
  FolderTree,
  Plus,
  ChevronRight,
  ChevronDown,
  Edit,
  Trash2,
  ArrowUp,
  ArrowDown,
  FolderInput,
  Upload,
  Image as ImageIcon,
  X,
  Save,
  Loader2,
  MoreVertical,
  Eye,
  EyeOff,
  Search,
  AlertTriangle,
  FolderPlus,
} from 'lucide-react';
import type { Category } from '../../types';
import { ImageAssetPicker } from './ImageAssetPicker';
import { extractImageUrl, getImageUrl } from '../../utils/imageUrl';
import {
  buildCategoryTree,
  flattenHierarchyOptions,
  getDescendantCategoryIds,
} from '../../utils/categoryTree';

interface AdminCategoriesManagerProps {
  onCategoriesChanged: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface CategoryFormState {
  name: string;
  slug: string;
  parentId: string;
  imageUrl: string;
  imagePublicId: string;
  description: string;
  sortOrder: number;
  active: boolean;
}

const initialFormState: CategoryFormState = {
  name: '',
  slug: '',
  parentId: '',
  imageUrl: '',
  imagePublicId: '',
  description: '',
  sortOrder: 0,
  active: true,
};

export const AdminCategoriesManager: React.FC<AdminCategoriesManagerProps> = ({
  onCategoriesChanged,
  showToast,
}) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Add / Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [form, setForm] = useState<CategoryFormState>({ ...initialFormState });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showAssetPicker, setShowAssetPicker] = useState(false);

  // Move Modal
  const [movingCat, setMovingCat] = useState<Category | null>(null);
  const [moveTargetParentId, setMoveTargetParentId] = useState<string>('');
  const [movingSaving, setMovingSaving] = useState(false);

  // Safe Delete Modal
  const [deletingCat, setDeletingCat] = useState<Category | null>(null);
  const [deleteInfo, setDeleteInfo] = useState<{
    productCount: number;
    childCount: number;
  }>({ productCount: 0, childCount: 0 });
  const [deleteChildrenAction, setDeleteChildrenAction] = useState<
    'delete_only' | 'delete_all' | 'move_children'
  >('delete_only');
  const [moveProductsTo, setMoveProductsTo] = useState<string>('');
  const [moveChildrenTo, setMoveChildrenTo] = useState<string>('');
  const [deletingBusy, setDeletingBusy] = useState(false);

  const fetchAdminCategories = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/admin/categories');
      if (res.data.success) {
        const list: Category[] = res.data.categories || [];
        setCategories(list);
        // Auto-expand root categories on initial load
        setExpandedIds((prev) => {
          if (prev.size > 0) return prev;
          return new Set(list.filter((c) => !c.parentId).map((c) => c._id));
        });
      }
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to load categories', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdminCategories();
  }, []);

  useEffect(() => {
    const closeMenu = () => setOpenMenuId(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const tree = useMemo(() => buildCategoryTree(categories, true), [categories]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => {
    setExpandedIds(new Set(categories.map((c) => c._id)));
  };

  const collapseAll = () => {
    setExpandedIds(new Set());
  };

  // Options for Parent Category selector (excludes self & descendants when editing)
  const parentOptions = useMemo(() => {
    const disabledIds = editingCat
      ? getDescendantCategoryIds(categories, editingCat._id)
      : undefined;
    return flattenHierarchyOptions(tree, { disabledIds });
  }, [tree, categories, editingCat]);

  const moveParentOptions = useMemo(() => {
    const disabledIds = movingCat
      ? getDescendantCategoryIds(categories, movingCat._id)
      : undefined;
    return flattenHierarchyOptions(tree, { disabledIds });
  }, [tree, categories, movingCat]);

  const openAddModal = (parentId = '') => {
    setEditingCat(null);
    setForm({
      ...initialFormState,
      parentId,
    });
    setShowModal(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCat(cat);
    const imgObj =
      cat.image && typeof cat.image === 'object'
        ? cat.image
        : { url: typeof cat.image === 'string' ? cat.image : '', publicId: '' };

    setForm({
      name: cat.name || '',
      slug: cat.slug || '',
      parentId: cat.parentId || '',
      imageUrl: imgObj.url || '',
      imagePublicId: imgObj.publicId || '',
      description: cat.description || '',
      sortOrder: cat.sortOrder ?? 0,
      active: cat.active !== false && cat.status !== 'inactive',
    });
    setShowModal(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append('images', file);
    fd.append('folder', 'categories');
    if (form.name) fd.append('prefix', form.name);
    if (editingCat?._id) fd.append('categoryId', editingCat._id);

    try {
      const res = await axios.post('/api/admin/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data.success && res.data.urls?.length) {
        setForm((prev) => ({
          ...prev,
          imageUrl: res.data.urls[0],
          imagePublicId: res.data.keys?.[0] || '',
        }));
        showToast(
          res.data.reusedCount > 0
            ? 'Image already exists. Existing image reused.'
            : 'Category image uploaded & optimized!'
        );
      }
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Error uploading image', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleQuickImageUpload = async (
    cat: Category,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('images', file);
    fd.append('folder', 'categories');
    fd.append('prefix', cat.name);
    fd.append('categoryId', cat._id);

    try {
      const uploadRes = await axios.post('/api/admin/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (uploadRes.data.success && uploadRes.data.urls?.length) {
        const url = uploadRes.data.urls[0];
        const publicId = uploadRes.data.keys?.[0] || '';
        await axios.put(`/api/admin/categories/${cat._id}`, {
          image: { url, publicId },
        });
        showToast(
          uploadRes.data.reusedCount > 0
            ? `Updated "${cat.name}" — existing image reused!`
            : `Updated image for "${cat.name}"!`
        );
        await fetchAdminCategories();
        onCategoriesChanged();
      }
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to update category image', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('Category name is required', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        name: form.name.trim(),
        parentId: form.parentId || null,
        image: {
          url: form.imageUrl.trim(),
          publicId: form.imagePublicId.trim(),
        },
        description: form.description.trim(),
        sortOrder: Number(form.sortOrder) || 0,
        active: form.active,
        status: form.active ? 'active' : 'inactive',
      };
      if (form.slug.trim()) payload.slug = form.slug.trim();

      if (editingCat) {
        await axios.put(`/api/admin/categories/${editingCat._id}`, payload);
        showToast(`Updated "${form.name.trim()}"`);
      } else {
        await axios.post('/api/admin/categories', payload);
        showToast(`Created category "${form.name.trim()}"`);
        if (form.parentId) {
          setExpandedIds((prev) => new Set([...prev, form.parentId]));
        }
      }

      setShowModal(false);
      await fetchAdminCategories();
      onCategoriesChanged();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to save category', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (cat: Category) => {
    const nextActive = !(cat.active !== false && cat.status !== 'inactive');
    try {
      await axios.patch(`/api/admin/categories/${cat._id}/status`, { active: nextActive });
      showToast(
        `"${cat.name}" is now ${nextActive ? 'Active (visible in Shop)' : 'Inactive (hidden)'}`
      );
      await fetchAdminCategories();
      onCategoriesChanged();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to update status', 'error');
    }
  };

  const handleReorder = async (cat: Category, direction: 'up' | 'down') => {
    try {
      await axios.patch(`/api/admin/categories/${cat._id}/order`, { direction });
      await fetchAdminCategories();
      onCategoriesChanged();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to reorder category', 'error');
    }
  };

  const handleConfirmMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingCat) return;
    setMovingSaving(true);
    try {
      await axios.patch(`/api/admin/categories/${movingCat._id}/move`, {
        parentId: moveTargetParentId || null,
      });
      showToast(`Moved "${movingCat.name}" successfully!`);
      if (moveTargetParentId) {
        setExpandedIds((prev) => new Set([...prev, moveTargetParentId]));
      }
      setMovingCat(null);
      await fetchAdminCategories();
      onCategoriesChanged();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to move category', 'error');
    } finally {
      setMovingSaving(false);
    }
  };

  const initiateDelete = (cat: Category) => {
    const directChildren = categories.filter((c) => c.parentId === cat._id);
    const descendants = getDescendantCategoryIds(categories, cat._id);
    const subtreeProducts = categories
      .filter((c) => descendants.has(c._id))
      .reduce((acc, c) => acc + (c.productCount || 0), 0);

    setDeletingCat(cat);
    setDeleteInfo({
      productCount: cat.productCount || 0,
      childCount: directChildren.length,
    });
    setDeleteChildrenAction('delete_only');
    setMoveProductsTo('');
    setMoveChildrenTo(cat.parentId || '');
    // Store subtree info in ref/derived memo below
    void subtreeProducts;
  };

  const deletingSubtreeIds = useMemo(
    () => (deletingCat ? getDescendantCategoryIds(categories, deletingCat._id) : new Set<string>()),
    [deletingCat, categories]
  );

  const affectedProductCount = useMemo(() => {
    if (!deletingCat) return 0;
    if (deleteChildrenAction === 'delete_all') {
      return categories
        .filter((c) => deletingSubtreeIds.has(c._id))
        .reduce((sum, c) => sum + (c.productCount || 0), 0);
    }
    return deletingCat.productCount || 0;
  }, [deletingCat, deleteChildrenAction, categories, deletingSubtreeIds]);

  const moveProductDestOptions = useMemo(() => {
    const excluded =
      deleteChildrenAction === 'delete_all'
        ? deletingSubtreeIds
        : deletingCat
        ? new Set([deletingCat._id])
        : new Set<string>();
    return flattenHierarchyOptions(tree, {
      disabledIds: excluded,
      disableInactive: true,
    });
  }, [tree, deleteChildrenAction, deletingSubtreeIds, deletingCat]);

  const moveChildrenDestOptions = useMemo(() => {
    return flattenHierarchyOptions(tree, { disabledIds: deletingSubtreeIds });
  }, [tree, deletingSubtreeIds]);

  const handleConfirmDelete = async () => {
    if (!deletingCat) return;
    if (affectedProductCount > 0 && !moveProductsTo) {
      showToast('Please select a category to move existing products to.', 'error');
      return;
    }

    setDeletingBusy(true);
    try {
      await axios.delete(`/api/admin/categories/${deletingCat._id}`, {
        data: {
          moveProductsTo: moveProductsTo || undefined,
          childrenAction: deleteInfo.childCount > 0 ? deleteChildrenAction : undefined,
          moveChildrenTo:
            deleteChildrenAction === 'move_children' ? moveChildrenTo || null : undefined,
        },
      });
      showToast(`Deleted "${deletingCat.name}" safely!`);
      setDeletingCat(null);
      await fetchAdminCategories();
      onCategoriesChanged();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to delete category', 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  // Filter tree by search keyword if entered
  const matchesSearch = (node: Category, term: string): boolean => {
    if (!term) return true;
    if (
      node.name.toLowerCase().includes(term) ||
      node.slug.toLowerCase().includes(term)
    ) {
      return true;
    }
    return (node.children || []).some((child) => matchesSearch(child, term));
  };

  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tree;
    const filterNodes = (nodes: Category[]): Category[] =>
      nodes
        .filter((n) => matchesSearch(n, q))
        .map((n) => ({
          ...n,
          children: n.children ? filterNodes(n.children) : [],
        }));
    return filterNodes(tree);
  }, [tree, search]);

  const renderTreeNodes = (
    nodes: Category[],
    depth = 0
  ): React.ReactNode => {
    return nodes.map((node, index) => {
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isExpanded = search.trim().length > 0 || expandedIds.has(node._id);
      const isActive = node.active !== false && node.status !== 'inactive';
      const imgUrl = extractImageUrl(node.image);
      const isFirst = index === 0;
      const isLast = index === nodes.length - 1;
      const childNestClass =
        depth < 3
          ? 'mt-2 space-y-2 pl-2.5 sm:pl-5 ml-2.5 sm:ml-4 border-l-2 border-slate-200/80 dark:border-slate-800'
          : 'mt-2 space-y-2 pl-1.5 sm:pl-5 ml-1 sm:ml-4 border-l-2 border-slate-200/80 dark:border-slate-800';

      return (
        <div key={node._id} className="select-none min-w-0">
          <div
            className={`group flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3 px-3 py-3 md:py-2.5 rounded-xl border transition min-w-0 ${
              isActive
                ? depth === 0
                  ? 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700 shadow-sm'
                  : 'bg-white/95 dark:bg-slate-900/90 border-slate-200/75 dark:border-slate-800/90 hover:border-brand-300 dark:hover:border-brand-700'
                : 'bg-slate-50/80 dark:bg-slate-900/40 border-slate-200/50 dark:border-slate-800/60 opacity-75'
            }`}
          >
            {/* Tier 1 (Mobile Top / Desktop Left): Expand + Thumbnail + Title + Badges */}
            <div className="flex items-start md:items-center gap-2.5 min-w-0 flex-1">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggleExpand(node._id)}
                  className="w-10 h-10 md:w-8 md:h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${node.name}`}
                  aria-expanded={isExpanded}
                  title={isExpanded ? 'Collapse' : 'Expand'}
                >
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className="w-10 h-10 md:w-8 md:h-8 flex items-center justify-center text-slate-300 dark:text-slate-700 text-xs shrink-0"
                >
                  {depth > 0 ? '├' : '•'}
                </span>
              )}

              {/* Category Thumbnail */}
              <div className="w-10 h-10 md:w-9 md:h-9 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center mt-0.5 md:mt-0">
                {imgUrl ? (
                  <img
                    src={getImageUrl(imgUrl)}
                    alt={node.name}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                      e.currentTarget.nextElementSibling?.classList.remove('hidden');
                    }}
                  />
                ) : null}
                <ImageIcon className={`w-4 h-4 text-slate-400 ${imgUrl ? 'hidden' : ''}`} />
              </div>

              {/* Name, Status, Count & Slug */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-col md:flex-row md:items-center gap-1 md:gap-2 min-w-0">
                  <span
                    className="font-bold text-sm text-slate-900 dark:text-white leading-snug break-words md:truncate min-w-0"
                    title={node.name}
                  >
                    {node.name}
                  </span>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        isActive
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full ${
                          isActive ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                      <span>{isActive ? 'Active' : 'Inactive'}</span>
                    </span>

                    {(node.productCount || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 shrink-0">
                        {node.productCount} {node.productCount === 1 ? 'product' : 'products'}
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                  /{node.slug} · order: {node.sortOrder ?? 0}
                </p>
              </div>
            </div>

            {/* Tier 2 (Mobile Action Bar / Desktop Right Controls) */}
            <div className="flex flex-wrap items-center justify-between md:justify-end gap-1.5 pt-2 md:pt-0 border-t border-slate-100 dark:border-slate-800/80 md:border-t-0 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={() => openAddModal(node._id)}
                className="min-h-[40px] md:min-h-[34px] px-3 md:px-2.5 text-xs md:text-[11px] font-bold text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/50 rounded-lg transition inline-flex items-center justify-center gap-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                title={`Add child category under ${node.name}`}
                aria-label={`Add child category under ${node.name}`}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add Child</span>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditModal(node)}
                  className="w-10 h-10 md:w-8 md:h-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  title={`Edit ${node.name}`}
                  aria-label={`Edit ${node.name}`}
                >
                  <Edit className="w-4 h-4 md:w-3.5 md:h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={isFirst}
                  onClick={() => handleReorder(node, 'up')}
                  className="w-10 h-10 md:w-8 md:h-8 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  title={`Move ${node.name} up`}
                  aria-label={`Move ${node.name} up`}
                >
                  <ArrowUp className="w-4 h-4 md:w-3.5 md:h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => handleReorder(node, 'down')}
                  className="w-10 h-10 md:w-8 md:h-8 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  title={`Move ${node.name} down`}
                  aria-label={`Move ${node.name} down`}
                >
                  <ArrowDown className="w-4 h-4 md:w-3.5 md:h-3.5" />
                </button>

                {/* More Actions Menu (⋮) */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuId(openMenuId === node._id ? null : node._id);
                    }}
                    className="w-10 h-10 md:w-8 md:h-8 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    title={`More actions for ${node.name}`}
                    aria-label={`More actions for ${node.name}`}
                    aria-expanded={openMenuId === node._id}
                    aria-haspopup="menu"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {openMenuId === node._id && (
                    <div
                      role="menu"
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-40 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          openEditModal(node);
                        }}
                        className="w-full px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                      >
                        <Edit className="w-3.5 h-3.5 text-brand-500" /> Edit Category
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          openAddModal(node._id);
                        }}
                        className="w-full px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                      >
                        <FolderPlus className="w-3.5 h-3.5 text-emerald-500" /> Add Child
                      </button>

                      <label
                        role="menuitem"
                        className="w-full px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-purple-500" /> Change Image
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            setOpenMenuId(null);
                            handleQuickImageUpload(node, e);
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          setMovingCat(node);
                          setMoveTargetParentId(node.parentId || '');
                        }}
                        className="w-full px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                      >
                        <FolderInput className="w-3.5 h-3.5 text-amber-500" /> Move to Parent
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          handleToggleStatus(node);
                        }}
                        className="w-full px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                      >
                        {isActive ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5 text-slate-500" /> Disable
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5 text-emerald-500" /> Enable
                          </>
                        )}
                      </button>

                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null);
                          initiateDelete(node);
                        }}
                        className="w-full px-3 py-2.5 text-left hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2 text-red-600 font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {hasChildren && isExpanded && (
            <div className={childNestClass}>
              {renderTreeNodes(node.children!, depth + 1)}
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-sm">
      {/* Header & Responsive Controls */}
      <div className="p-4 sm:p-5 rounded-t-2xl border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="min-w-0">
          <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-2">
            <FolderTree className="w-4 h-4 text-brand-500 shrink-0" />
            <span>Shop Categories & Hierarchy ({categories.length})</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage unlimited nested categories, images, order, and visibility. Changes reflect live on the Shop page.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search categories..."
              aria-label="Search categories"
              className="w-full min-h-[42px] sm:min-h-[38px] pl-9 sm:pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/30 text-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={expandAll}
              className="min-h-[40px] sm:min-h-[38px] px-3 py-2 text-xs sm:text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition text-center whitespace-nowrap"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="min-h-[40px] sm:min-h-[38px] px-3 py-2 text-xs sm:text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition text-center whitespace-nowrap"
            >
              Collapse
            </button>
            <button
              type="button"
              onClick={() => openAddModal('')}
              className="col-span-2 sm:col-span-1 min-h-[42px] sm:min-h-[38px] px-3.5 py-2 bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Add Category</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tree Content */}
      <div className="p-3 sm:p-5 rounded-b-2xl bg-slate-50/50 dark:bg-slate-950/30 space-y-2.5 min-h-[260px]">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-400 text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-brand-500" />
            Loading category hierarchy...
          </div>
        ) : filteredTree.length === 0 ? (
          <div className="text-center py-12 space-y-3">
            <p className="text-xs text-slate-500">No categories match your search.</p>
            <button
              type="button"
              onClick={() => openAddModal('')}
              className="px-4 py-2 bg-brand-600 text-white text-xs font-bold rounded-xl"
            >
              + Create Root Category
            </button>
          </div>
        ) : (
          renderTreeNodes(filteredTree)
        )}
      </div>

      {/* ══════════════════════════════════════════════════════ */}
      {/* ADD / EDIT CATEGORY MODAL */}
      {/* ══════════════════════════════════════════════════════ */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 w-full sm:max-w-lg border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-3.5 mb-4">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  {editingCat ? `Edit Category: ${editingCat.name}` : 'Add Category'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure hierarchy, image, ordering & visibility
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-8 h-8 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                <X className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. CP PLUS Cameras"
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500/30 text-slate-800 dark:text-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Parent Category
                </label>
                <select
                  value={form.parentId}
                  onChange={(e) => setForm({ ...form, parentId: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500/30 text-slate-800 dark:text-slate-200 font-mono"
                >
                  <option value="">Root Category (Top Level)</option>
                  {parentOptions.map((opt) => (
                    <option key={opt._id} value={opt._id} disabled={opt.disabled}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Category Image */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-brand-500" /> Category Image
                  </label>
                  {form.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, imageUrl: '', imagePublicId: '' }))
                      }
                      className="text-[11px] font-bold text-red-500 hover:underline"
                    >
                      Remove Image
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                    {form.imageUrl ? (
                      <img
                        src={getImageUrl(form.imageUrl)}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-400" />
                    )}
                  </div>

                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-2 px-3 py-2 bg-brand-600 hover:bg-brand-500 text-white font-bold rounded-xl cursor-pointer transition shadow-sm">
                        {uploading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {uploading
                            ? 'Optimizing & Uploading...'
                            : form.imageUrl
                            ? 'Change Image'
                            : 'Upload Image'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          className="hidden"
                          disabled={uploading}
                          onChange={handleImageUpload}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowAssetPicker(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-brand-500 text-slate-700 dark:text-slate-200 font-bold rounded-xl transition"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-brand-500" />
                        <span>Choose Existing</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={form.imageUrl}
                      onChange={(e) =>
                        setForm({ ...form, imageUrl: e.target.value, imagePublicId: '' })
                      }
                      placeholder="Or paste image URL..."
                      className="w-full bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Short description shown on Shop page..."
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500/30 text-slate-800 dark:text-slate-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Custom Slug (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="auto-generated"
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.sortOrder}
                    onChange={(e) =>
                      setForm({ ...form, sortOrder: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                <div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block">
                    Category Status: {form.active ? 'Active' : 'Inactive'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Inactive categories are hidden from the public Shop page
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="w-4 h-4 text-brand-600 rounded accent-brand-600"
                />
              </label>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="flex-[2] py-2.5 bg-brand-600 hover:bg-brand-500 disabled:opacity-50 text-white font-bold rounded-xl shadow-md flex items-center justify-center gap-1.5 transition"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  {editingCat ? 'Update Category' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* MOVE CATEGORY MODAL */}
      {/* ══════════════════════════════════════════════════════ */}
      {movingCat && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 w-full max-w-md border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <FolderInput className="w-4 h-4 text-amber-500" />
                Move "{movingCat.name}"
              </h3>
              <button
                type="button"
                onClick={() => setMovingCat(null)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleConfirmMove} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Select New Parent Category
                </label>
                <select
                  value={moveTargetParentId}
                  onChange={(e) => setMoveTargetParentId(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-mono"
                >
                  <option value="">Root Category (Top Level)</option>
                  {moveParentOptions.map((opt) => (
                    <option key={opt._id} value={opt._id} disabled={opt.disabled}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Circular moves into self or descendant subcategories are prevented automatically.
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMovingCat(null)}
                  className="flex-1 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={movingSaving}
                  className="flex-1 py-2.5 bg-brand-600 hover:bg-brand-500 text-white rounded-xl font-bold flex items-center justify-center gap-1.5"
                >
                  {movingSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Move Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════ */}
      {/* SAFE DELETE CATEGORY MODAL */}
      {/* ══════════════════════════════════════════════════════ */}
      {deletingCat && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 w-full max-w-md border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  Delete "{deletingCat.name}"?
                </h3>
                <p className="text-slate-500 mt-0.5">
                  Safe deletion checks ensure no products or subcategories are left orphaned.
                </p>
              </div>
            </div>

            {deleteInfo.childCount > 0 && (
              <div className="p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl space-y-2.5">
                <p className="font-bold text-amber-800 dark:text-amber-300">
                  This category contains {deleteInfo.childCount} child{' '}
                  {deleteInfo.childCount === 1 ? 'category' : 'categories'}. What would you like to do?
                </p>

                <div className="space-y-1.5">
                  {[
                    {
                      value: 'delete_only',
                      label: 'Delete Category Only (promote children up one level)',
                    },
                    {
                      value: 'delete_all',
                      label: 'Delete Category + All Children',
                    },
                    {
                      value: 'move_children',
                      label: 'Move Children to Another Category',
                    },
                  ].map((opt) => (
                    <label
                      key={opt.value}
                      className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200"
                    >
                      <input
                        type="radio"
                        name="childrenAction"
                        checked={deleteChildrenAction === opt.value}
                        onChange={() => setDeleteChildrenAction(opt.value as any)}
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>

                {deleteChildrenAction === 'move_children' && (
                  <select
                    value={moveChildrenTo}
                    onChange={(e) => setMoveChildrenTo(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg border border-amber-300 dark:border-amber-700 font-mono text-slate-800 dark:text-slate-200"
                  >
                    <option value="">Root Level</option>
                    {moveChildrenDestOptions.map((opt) => (
                      <option key={opt._id} value={opt._id} disabled={opt.disabled}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {affectedProductCount > 0 && (
              <div className="p-3.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl space-y-2">
                <p className="font-bold text-red-700 dark:text-red-300">
                  This category contains {affectedProductCount} product
                  {affectedProductCount === 1 ? '' : 's'}. Please move the products to another
                  category before deleting.
                </p>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Move products to:
                  </label>
                  <select
                    required
                    value={moveProductsTo}
                    onChange={(e) => setMoveProductsTo(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 p-2 rounded-lg border border-red-300 dark:border-red-700 font-mono text-slate-800 dark:text-slate-200"
                  >
                    <option value="">Select Category...</option>
                    {moveProductDestOptions.map((opt) => (
                      <option key={opt._id} value={opt._id} disabled={opt.disabled}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingCat(null)}
                className="flex-1 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy || (affectedProductCount > 0 && !moveProductsTo)}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-xl font-bold flex items-center justify-center gap-1.5"
              >
                {deletingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Asset Picker Modal */}
      <ImageAssetPicker
        isOpen={showAssetPicker}
        onClose={() => setShowAssetPicker(false)}
        onSelect={(asset) => {
          setForm((prev) => ({
            ...prev,
            imageUrl: asset.url,
            imagePublicId: asset.publicId,
          }));
          showToast('Existing image selected from asset library!');
        }}
        title="Select Category Image"
      />
    </div>
  );
};
