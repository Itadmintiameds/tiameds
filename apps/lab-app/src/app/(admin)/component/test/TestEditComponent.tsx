import { updateTest } from '@/../../services/testService';
import { useLabs } from '@/context/LabContext';
import { TestList } from '@/types/test/testlist';
import { Plus } from 'lucide-react';
import React from 'react';
import { FaTag, FaVial, FaTimes } from 'react-icons/fa';
import { toast } from 'react-toastify';
import Loader from '../common/Loader';
import TatInput from './TatInput';

interface TestEditComponentProps {
    updateList: boolean;
    setUpdateList: (value: boolean) => void;
    closeModal: () => void;
    test: TestList | undefined;
}

const TestEditComponent = ({ updateList, setUpdateList, closeModal, test }: TestEditComponentProps) => {
    const [isLoading, setIsLoading] = React.useState<boolean>(false);
    const [formData, setFormData] = React.useState({
        id: test?.id || 0,
        category: test?.category || '',
        name: test?.name || '',
        price: test?.price?.toString() || undefined, // Store as string
        testNameAbbr: test?.testNameAbbr || '',
        turnAroundSeconds: test?.turnAroundSeconds as number | undefined,
    });
    const { currentLab } = useLabs();

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;

        if (name === 'testNameAbbr') {
            // Short name: letters, numbers, spaces and hyphens (max 50, matches backend column)
            if (/^[a-zA-Z0-9\s\-]*$/.test(value) && value.length <= 50) {
                setFormData((prev) => ({ ...prev, testNameAbbr: value.toUpperCase() }));
            }
        } else if (name === 'price') {
            // Only allow numbers with max 2 digits after decimal
            if (value === '' || /^\d+(\.\d{0,2})?$/.test(value)) {
                setFormData((prev) => ({
                    ...prev,
                    [name]: value === '' ? undefined : value
                }));
            }
        } else if (name === 'category' || name === 'name') {
            // Allow letters, numbers, spaces, and hyphens only (no underscores, periods, or special chars)
            // Allow spaces to be typed freely, will be cleaned up on submit
            if (/^[a-zA-Z0-9\s\-]*$/.test(value)) {
                setFormData((prev) => ({
                    ...prev,
                    [name]: value.toUpperCase()
                }));
            }
        }
    };

    const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        
        // Clean up and validate input
        const cleanedCategory = formData.category.trim().replace(/\s+/g, ' '); // Remove extra spaces
        const cleanedName = formData.name.trim().replace(/\s+/g, ' '); // Remove extra spaces
        
        if (!cleanedCategory) {
            toast.error('Category is required');
            return;
        }
        if (!cleanedName) {
            toast.error('Test name is required');
            return;
        }
        if (formData.price === undefined || Number(formData.price) < 0) {
            toast.error('Price must be a valid positive number');
            return;
        }

        if (currentLab) {
            setIsLoading(true);
            const updatedData = {
                ...formData,
                category: test?.category ?? cleanedCategory,
                name: cleanedName,
                price: Number(formData.price) || 0, // Convert string to number when submitting
                testNameAbbr: formData.testNameAbbr.trim().replace(/\s+/g, ' '),
                turnAroundSeconds: formData.turnAroundSeconds, // undefined clears the TAT
            };
            updateTest(currentLab.id.toString(), test?.id.toString() || '', updatedData)
                .then((held) => {
                    if (held) toast.info("Sent for approval. The changes are applied once approved.");
                    else toast.success("Test updated successfully");
                    setUpdateList(!updateList);
                    closeModal();
                })
                .catch((err) => {
                    toast.error(err.message || "Failed to update test");
                })
                .finally(() => setIsLoading(false));
        }
    }

    return (
        <div className="w-full">
            <form onSubmit={handleSubmit} className="space-y-5">
                {/* Test Information Section */}
                <div className="bg-info-50 rounded-lg p-4 space-y-4">
                    <h4 className="font-semibold text-info-700 text-p3 flex items-center gap-2">
                        <FaVial className="text-info-600" size={16} />
                        Test Information
                    </h4>
                    
                    {/* Category Input */}
                    <div>
                        <label htmlFor="category" className="block text-p3 font-medium text-pneutral-900 mb-1.5">
                            Category <span className="text-warning-500">*</span>
                        </label>
                        <div className="relative">
                            <FaTag className="absolute top-1/2 -translate-y-1/2 left-3 text-pneutral-400" size={14} />
                            <input
                                id="category"
                                type="text"
                                name="category"
                                value={formData.category}
                                onChange={handleInputChange}
                                className="w-full rounded-lg border border-pneutral-200 pl-9 pr-4 py-2 text-p3 bg-pneutral-100 text-pneutral-500 cursor-not-allowed"
                                placeholder="Enter category"
                                readOnly
                                disabled
                            />
                        </div>
                    </div>

                    {/* Name Input */}
                    <div>
                        <label htmlFor="name" className="block text-p3 font-medium text-pneutral-900 mb-1.5">
                            Test Name <span className="text-warning-500">*</span>
                        </label>
                        <div className="relative">
                            <FaVial className="absolute top-1/2 -translate-y-1/2 left-3 text-pneutral-400" size={14} />
                            <input
                                id="name"
                                type="text"
                                name="name"
                                value={formData.name}
                                onChange={handleInputChange}
                                className="w-full rounded-lg border border-pneutral-200 pl-9 pr-4 py-2 text-p3 focus:border-secondary-500 focus:outline-none focus:ring-1 focus:ring-secondary-500 bg-white"
                                placeholder="Enter test name"
                                required
                            />
                        </div>
                    </div>

                    {/* Short Name Input */}
                    <div>
                        <label htmlFor="testNameAbbr" className="block text-p3 font-medium text-pneutral-900 mb-1.5">
                            Short Name
                        </label>
                        <div className="relative">
                            <FaVial className="absolute top-1/2 -translate-y-1/2 left-3 text-pneutral-400" size={14} />
                            <input
                                id="testNameAbbr"
                                type="text"
                                name="testNameAbbr"
                                value={formData.testNameAbbr}
                                onChange={handleInputChange}
                                className="w-full rounded-lg border border-pneutral-200 pl-9 pr-4 py-2 text-p3 focus:border-secondary-500 focus:outline-none focus:ring-1 focus:ring-secondary-500 bg-white"
                                placeholder="Enter short name (e.g. CBC)"
                            />
                        </div>
                    </div>

                    {/* TAT Input */}
                    <div>
                        <label htmlFor="tat-hours" className="block text-p3 font-medium text-pneutral-900 mb-1.5">
                            TAT (Turn Around Time)
                        </label>
                        <TatInput
                            idPrefix="tat"
                            initialSeconds={test?.turnAroundSeconds}
                            onChange={(seconds) => setFormData((prev) => ({ ...prev, turnAroundSeconds: seconds }))}
                        />
                    </div>
                </div>

                {/* Pricing Information Section */}
                <div className="bg-danger-100 rounded-lg p-4 space-y-4">
                    <h4 className="font-semibold text-warning-800 text-p3 flex items-center gap-2">
                        <FaTag className="text-success-800" size={16} />
                        Pricing Information
                    </h4>
                    
                    {/* Price Input */}
                    <div>
                        <label htmlFor="price" className="block text-p3 font-medium text-pneutral-900 mb-1.5">
                            Price <span className="text-warning-500">*</span>
                        </label>
                        <div className="relative">
                            <span className="absolute top-1/2 -translate-y-1/2 left-3 text-pneutral-400 font-medium">₹</span>
                            <input
                                id="price"
                                type="text"
                                inputMode="decimal"
                                name="price"
                                value={formData.price ?? ''}
                                onChange={handleInputChange}
                                onKeyDown={(e) => {
                                    if (!/[0-9.]|\b/.test(e.key)) {
                                        e.preventDefault();
                                    }
                                    // Prevent multiple dots
                                    if (e.key === '.' && e.currentTarget.value.includes('.')) {
                                        e.preventDefault();
                                    }
                                }}
                                onBlur={(e) => {
                                    const val = e.target.value;
                                    if (val && !/^\d+(\.\d{1,2})?$/.test(val)) {
                                        e.target.value = '';
                                        setFormData((prev) => ({ ...prev, price: undefined }));
                                    }
                                }}
                                pattern="^\d+(\.\d{0,2})?$"
                                className="w-full rounded-lg border border-pneutral-200 pl-9 pr-4 py-2 text-p3 focus:border-secondary-500 focus:outline-none focus:ring-1 focus:ring-secondary-500 bg-white"
                                placeholder="Enter price"
                                required
                            />
                        </div>
                    </div>
                </div>

                {/* Action Buttons */}
                {isLoading ? (
                    <div className="flex justify-center items-center py-4">
                        <Loader type="progress" fullScreen={false} text="Updating test..." />
                    </div>
                ) : (
                    <div className="flex justify-end gap-3 pt-2 border-t border-pneutral-200">
                        <button
                            type="button"
                            onClick={closeModal}
                            className="px-4 py-2 text-p3 border border-pneutral-400 font-medium text-pneutral-700 bg-pneutral-50 rounded-full flex items-center gap-1"
                        >
                            <FaTimes size={16} />
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="px-4 py-2 text-p3 font-medium text-pneutral-50 bg-secondary-700 rounded-full flex items-center gap-1"
                        >
                            <Plus size={16} />
                            Update Test
                        </button>
                    </div>
                )}
            </form>
        </div>
    )
}

export default TestEditComponent;












// code written by Abhishek , ..................do not delete the code below ....................

// import { updateTest } from '@/../../services/testService';
// import { useLabs } from '@/context/LabContext';
// import { TestList } from '@/types/test/testlist';
// import { Plus } from 'lucide-react';
// import React from 'react';
// import { FaClipboardList, FaRupeeSign, FaTag, FaVial, FaTimes } from 'react-icons/fa';
// import { toast } from 'react-toastify';
// // import Button from '../common/Button';
// import Loader from '../common/Loader';

// interface TestEditComponentProps {
//     updateList: boolean;
//     setUpdateList: (value: boolean) => void;
//     closeModal: () => void;
//     test: TestList | undefined;
// }

// const TestEditComponent = ({ updateList, setUpdateList, closeModal, test }: TestEditComponentProps) => {
//     const [isLoading, setIsLoading] = React.useState<boolean>(false);
//     const [formData, setFormData] = React.useState({
//         id: test?.id || 0,
//         category: test?.category || '',
//         name: test?.name || '',
//         price: test?.price?.toString() || undefined, // Store as string
//     });
//     const { currentLab } = useLabs();

//     const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
//         const { name, value } = e.target;
        
//         if (name === 'price') {
//             // Only allow numbers with max 2 digits after decimal
//             if (value === '' || /^\d+(\.\d{0,2})?$/.test(value)) {
//                 setFormData((prev) => ({
//                     ...prev,
//                     [name]: value === '' ? undefined : value
//                 }));
//             }
//         } else if (name === 'category' || name === 'name') {
//             // Allow letters, numbers, spaces, and hyphens only (no underscores, periods, or special chars)
//             // Allow spaces to be typed freely, will be cleaned up on submit
//             if (/^[a-zA-Z0-9\s\-]*$/.test(value)) {
//                 setFormData((prev) => ({
//                     ...prev,
//                     [name]: value.toUpperCase()
//                 }));
//             }
//         }
//     };

//     const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
//         e.preventDefault();
        
//         // Clean up and validate input
//         const cleanedCategory = formData.category.trim().replace(/\s+/g, ' '); // Remove extra spaces
//         const cleanedName = formData.name.trim().replace(/\s+/g, ' '); // Remove extra spaces
        
//         if (!cleanedCategory) {
//             toast.error('Category is required');
//             return;
//         }
//         if (!cleanedName) {
//             toast.error('Test name is required');
//             return;
//         }
//         if (formData.price === undefined || Number(formData.price) < 0) {
//             toast.error('Price must be a valid positive number');
//             return;
//         }
        
//         if (currentLab) {
//             setIsLoading(true);
//             const updatedData = {
//                 ...formData,
//                 category: cleanedCategory,
//                 name: cleanedName,
//                 price: Number(formData.price) || 0 // Convert string to number when submitting
//             };
//             updateTest(currentLab.id.toString(), test?.id.toString() || '', updatedData)
//                 .then(() => {
//                     toast.success("Test updated successfully");
//                     setUpdateList(!updateList);
//                     closeModal();
//                 })
//                 .catch((err) => {
//                     toast.error(err.message || "Failed to update test");
//                 })
//                 .finally(() => setIsLoading(false));
//         }
//     }

//     return (
//         <div className="w-full">
//             <form onSubmit={handleSubmit} className="space-y-4">
//                 {/* Test Information Section */}
//                 <div className="bg-green-50 p-3 rounded-lg border border-green-100 space-y-3">
//                     <h4 className="font-semibold text-green-800 mb-2 flex items-center">
//                         <FaVial className="mr-2 text-green-600" /> Test Information
//                     </h4>
                    
//                     {/* Category Input */}
//                     <div className="relative">
//                         <label htmlFor="category" className="block text-sm font-medium text-gray-600 mb-1">
//                             Category
//                         </label>
//                         <div className="relative">
//                             <FaTag className="absolute top-2.5 left-3 text-gray-400" />
//                             <input
//                                 id="category"
//                                 type="text"
//                                 name="category"
//                                 value={formData.category}
//                                 onChange={handleInputChange}
//                                 className="border border-green-300 rounded-lg pl-10 pr-4 py-2 w-full focus:ring-2 focus:ring-green-500 focus:outline-none bg-white text-sm"
//                                 placeholder="Enter category"
//                             />
//                         </div>
//                     </div>

//                     {/* Name Input */}
//                     <div className="relative">
//                         <label htmlFor="name" className="block text-sm font-medium text-gray-600 mb-1">
//                             Test Name
//                         </label>
//                         <div className="relative">
//                             <FaClipboardList className="absolute top-2.5 left-3 text-gray-400" />
//                             <input
//                                 id="name"
//                                 type="text"
//                                 name="name"
//                                 value={formData.name}
//                                 onChange={handleInputChange}
//                                 className="border border-green-300 rounded-lg pl-10 pr-4 py-2 w-full focus:ring-2 focus:ring-green-500 focus:outline-none bg-white text-sm"
//                                 placeholder="Enter test name"
//                             />
//                         </div>
//                     </div>
//                 </div>

//                 {/* Pricing Information Section */}
//                 <div className="bg-yellow-50 p-3 rounded-lg border border-yellow-100 space-y-3">
//                     <h4 className="font-semibold text-yellow-800 mb-2 flex items-center">
//                         <FaRupeeSign className="mr-2 text-yellow-600" /> Pricing Information
//                     </h4>
                    
//                     {/* Price Input */}
//                     <div className="relative">
//                         <label htmlFor="price" className="block text-sm font-medium text-gray-600 mb-1">
//                             Price
//                         </label>
//                         <div className="relative">
//                             <FaRupeeSign className="absolute top-2.5 left-3 text-gray-400" />
//                             <input
//                                 id="price"
//                                 type="text"
//                                 inputMode="decimal"
//                                 name="price"
//                                 value={formData.price ?? ''}
//                                 onChange={handleInputChange}
//                                 onKeyDown={(e) => {
//                                     if (!/[0-9.]|\b/.test(e.key)) {
//                                         e.preventDefault();
//                                     }
//                                     // Prevent multiple dots
//                                     if (e.key === '.' && e.currentTarget.value.includes('.')) {
//                                         e.preventDefault();
//                                     }
//                                 }}
//                                 onBlur={(e) => {
//                                     const val = e.target.value;
//                                     if (val && !/^\d+(\.\d{1,2})?$/.test(val)) {
//                                         e.target.value = '';
//                                         setFormData((prev) => ({ ...prev, price: undefined }));
//                                     }
//                                 }}
//                                 pattern="^\d+(\.\d{0,2})?$"
//                                 className="border border-yellow-300 rounded-lg pl-10 pr-4 py-2 w-full focus:ring-2 focus:ring-yellow-500 focus:outline-none bg-white text-sm"
//                                 placeholder="Enter price"
//                             />
//                         </div>
//                     </div>
//                 </div>

//                 {/* Action Buttons */}
//                 {isLoading ? (
//                     <div className="flex justify-center items-center py-4">
//                         <Loader />
//                     </div>
//                 ) : (
//                     <div className="flex justify-end space-x-3">
//                         <button
//                             type="button"
//                             onClick={closeModal}
//                             className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed border border-gray-200 flex items-center gap-2"
//                         >
//                             <FaTimes className="h-4 w-4" />
//                             Cancel
//                         </button>
//                         <button
//                             type="submit"
//                             className="px-4 py-2 text-sm font-medium text-white rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
//                             style={{
//                                 background: `linear-gradient(135deg, #8B5CF6 0%, #7C3AED 100%)`
//                             }}
//                         >
//                             <Plus className="h-4 w-4" />
//                             Update Test
//                         </button>
//                     </div>
//                 )}
//             </form>
//         </div>
//     )
// }

// export default TestEditComponent;