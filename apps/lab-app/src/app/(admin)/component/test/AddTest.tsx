'use client';

import { addTest } from '@/../services/testService';
import { useLabs } from '@/context/LabContext';
import { testFormDataSchema } from '@/schema/testFormDataSchema';
import React, { useState } from 'react';
import { FaTag, FaVial, FaTimes } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import Loader from '../common/Loader';
import TatInput from './TatInput';

interface AddTestProps {
  closeModal: () => void;
  updateList: boolean;
  setUpdateList: React.Dispatch<React.SetStateAction<boolean>>;
}

const AddTest = ({ closeModal, updateList, setUpdateList }: AddTestProps) => {
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [formData, setFormData] = useState({
    category: '',
    name: '',
    price: undefined as string | undefined,
    testNameAbbr: '',
    turnAroundSeconds: undefined as number | undefined,
  });
  // Bumped after a successful add so the (uncontrolled) TAT boxes reset too
  const [tatResetKey, setTatResetKey] = useState(0);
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
    } else if (name === 'category') {
      // Category: Only allow letters, spaces, and hyphens (no numbers)
      if (/^[a-zA-Z\s\-]*$/.test(value)) {
        setFormData((prev) => ({
          ...prev,
          [name]: value.toUpperCase()
        }));
      }
    } else if (name === 'name') {
      // Test Name: Allow alphanumeric (letters and numbers), spaces, and hyphens
      if (/^[a-zA-Z0-9\s\-]*$/.test(value)) {
        setFormData((prev) => ({
          ...prev,
          [name]: value.toUpperCase()
        }));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Clean up and validate input
    const cleanedCategory = formData.category.trim().replace(/\s+/g, ' ');
    const cleanedName = formData.name.trim().replace(/\s+/g, ' ');
    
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

    try {
      const dataForValidation = {
        ...formData,
        price: Number(formData.price) || 0
      };
      testFormDataSchema.parse(dataForValidation);
      const testListData = {
        category: cleanedCategory,
        name: cleanedName,
        price: Number(formData.price) || 0,
        testNameAbbr: formData.testNameAbbr.trim().replace(/\s+/g, ' '),
        turnAroundSeconds: formData.turnAroundSeconds,
        id: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      if (currentLab) {
        setIsLoading(true);
        const held = await addTest(currentLab.id.toString(), testListData);
        setUpdateList(!updateList);
        setIsLoading(false);
        if (held) toast.info('Sent for approval. The test is added once it is approved.', { autoClose: 3000 });
        else toast.success('Test added successfully!', { autoClose: 2000 });
        setFormData({ category: '', name: '', price: undefined, testNameAbbr: '', turnAroundSeconds: undefined });
        setTatResetKey((k) => k + 1);
        closeModal();
      } else {
        toast.error('Current lab is not selected.');
      }
    } catch (err) {
      setIsLoading(false);
      if (err instanceof z.ZodError) {
        toast.error(err.errors[0].message);
      } else {
        toast.error((err as Error).message);
      }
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
                className="w-full rounded-lg border border-pneutral-200 pl-9 pr-4 py-2 text-p3 focus:border-secondary-500 focus:outline-none focus:ring-1 focus:ring-secondary-500 bg-white"
                placeholder="Enter category"
                required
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
              key={tatResetKey}
              idPrefix="tat"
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
            <Loader type="progress" fullScreen={false} text="Adding test..." />
          </div>
        ) : (
          <div className="flex justify-end gap-3 pt-2 border-t border-pneutral-200">
            <button
              type="button"
              onClick={closeModal}
              className="px-4 py-2 text-p3 border border-pneutral-400 font-medium text-pneutral-700 bg-pneutral-50 rounded-full  flex items-center gap-1"
            >
              <FaTimes size={16} />
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-p3 font-medium text-pneutral-50 bg-secondary-700 rounded-full flex items-center gap-1"
            >
              <Plus size={16} />
              Add Test
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default AddTest;













// code written by Abhishek , ..................do not delete the code below ....................

// import { addTest } from '@/../services/testService';
// import { useLabs } from '@/context/LabContext';
// import { testFormDataSchema } from '@/schema/testFormDataSchema';
// import React, { useState } from 'react';
// import { FaClipboardList, FaRupeeSign, FaTag, FaVial, FaTimes } from 'react-icons/fa';
// import { toast } from 'react-toastify';
// import { z } from 'zod';
// // import Button from '../common/Button';
// import { Plus } from 'lucide-react';
// import Loader from '../common/Loader';

// interface AddTestProps {
//   closeModal: () => void;
//   updateList: boolean;
//   setUpdateList: React.Dispatch<React.SetStateAction<boolean>>;
// }

// // interface TestForm {
// //   category: string;
// //   name: string;
// //   price?: number; // Changed from number to optional

// // }


// const AddTest = ({ closeModal, updateList, setUpdateList }: AddTestProps) => {
//   const [isLoading, setIsLoading] = useState<boolean>(false);
//   const [formData, setFormData] = useState({
//     category: '',
//     name: '',
//     price: undefined as string | undefined,
//   });
//   const { currentLab } = useLabs();

//   const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
//     const { name, value } = e.target;
    
//     if (name === 'price') {
//       // Only allow numbers with max 2 digits after decimal
//       if (value === '' || /^\d+(\.\d{0,2})?$/.test(value)) {
//         setFormData((prev) => ({
//           ...prev,
//           [name]: value === '' ? undefined : value
//         }));
//       }
//     } else if (name === 'category') {
//       // Category: Only allow letters, spaces, and hyphens (no numbers)
//       if (/^[a-zA-Z\s\-]*$/.test(value)) {
//         setFormData((prev) => ({
//           ...prev,
//           [name]: value.toUpperCase()
//         }));
//       }
//     } else if (name === 'name') {
//       // Test Name: Allow alphanumeric (letters and numbers), spaces, and hyphens
//       if (/^[a-zA-Z0-9\s\-]*$/.test(value)) {
//         setFormData((prev) => ({
//           ...prev,
//           [name]: value.toUpperCase()
//         }));
//       }
//     }
//   };

//   const handleSubmit = async (e: React.FormEvent) => {
//     e.preventDefault();
    
//     // Clean up and validate input
//     const cleanedCategory = formData.category.trim().replace(/\s+/g, ' '); // Remove extra spaces
//     const cleanedName = formData.name.trim().replace(/\s+/g, ' '); // Remove extra spaces
    
//     if (!cleanedCategory) {
//       toast.error('Category is required');
//       return;
//     }
//     if (!cleanedName) {
//       toast.error('Test name is required');
//       return;
//     }
//     if (formData.price === undefined || Number(formData.price) < 0) {
//       toast.error('Price must be a valid positive number');
//       return;
//     }
    
//     try {
//       // Convert price to number for schema validation
//       const dataForValidation = {
//         ...formData,
//         price: Number(formData.price) || 0
//       };
//       testFormDataSchema.parse(dataForValidation);
//       const testListData = {
//         category: cleanedCategory,
//         name: cleanedName,
//         price: Number(formData.price) || 0, // Ensure price is 0 if undefined when submitting
//         id: 0,
//         createdAt: new Date().toISOString(),
//         updatedAt: new Date().toISOString(),
//       };
//       if (currentLab) {
//         setIsLoading(true);
//         await addTest(currentLab.id.toString(), testListData);
//         setUpdateList(!updateList);
//         setIsLoading(false);
//         toast.success('Test added successfully!', { autoClose: 2000 });
//         setFormData({ category: '', name: '', price: undefined });
//         closeModal();
//       } else {
//         toast.error('Current lab is not selected.');
//       }
//     } catch (err) {
//       if (err instanceof z.ZodError) {
//         toast.error(err.errors[0].message);
//       } else {
//         toast.error((err as Error).message);
//       }
//     }
//   }

//   return (
//     <div className="w-full">
//       <form onSubmit={handleSubmit} className="space-y-4">
//         {/* Test Information Section */}
//         <div className="bg-green-50 p-3 rounded-lg border border-green-100 space-y-3">
//           <h4 className="font-semibold text-green-800 mb-2 flex items-center">
//             <FaVial className="mr-2 text-green-600" /> Test Information
//           </h4>
          
//           {/* Category Input */}
//           <div className="relative">
//             <label htmlFor="category" className="block text-sm font-medium text-gray-600 mb-1">
//               Category
//             </label>
//             <div className="relative">
//               <FaTag className="absolute top-2.5 left-3 text-gray-400" />
//               <input
//                 id="category"
//                 type="text"
//                 name="category"
//                 value={formData.category}
//                 onChange={handleInputChange}
//                 className="border border-green-300 rounded-lg pl-10 pr-4 py-2 w-full focus:ring-2 focus:ring-green-500 focus:outline-none bg-white text-sm"
//                 placeholder="Enter category"
//               />
//             </div>
//           </div>

//           {/* Name Input */}
//           <div className="relative">
//             <label htmlFor="name" className="block text-sm font-medium text-gray-600 mb-1">
//               Test Name
//             </label>
//             <div className="relative">
//               <FaClipboardList className="absolute top-2.5 left-3 text-gray-400" />
//               <input
//                 id="name"
//                 type="text"
//                 name="name"
//                 value={formData.name}
//                 onChange={handleInputChange}
//                 className="border border-green-300 rounded-lg pl-10 pr-4 py-2 w-full focus:ring-2 focus:ring-green-500 focus:outline-none bg-white text-sm"
//                 placeholder="Enter test name"
//               />
//             </div>
//           </div>
//         </div>

//         {/* Pricing Information Section */}
//         <div className="bg-yellow-50 p-3 rounded-lg border border-yellow-100 space-y-3">
//           <h4 className="font-semibold text-yellow-800 mb-2 flex items-center">
//             <FaRupeeSign className="mr-2 text-yellow-600" /> Pricing Information
//           </h4>
          
//           {/* Price Input */}
//           <div className="relative">
//             <label htmlFor="price" className="block text-sm font-medium text-gray-600 mb-1">
//               Price
//             </label>
//             <div className="relative">
//               <FaRupeeSign className="absolute top-2.5 left-3 text-gray-400" />
//               <input
//                 id="price"
//                 type="text"
//                 inputMode="decimal"
//                 name="price"
//                 value={formData.price ?? ''}
//                 onChange={handleInputChange}
//                 onKeyDown={(e) => {
//                   if (!/[0-9.]|\b/.test(e.key)) {
//                     e.preventDefault();
//                   }
//                   // Prevent multiple dots
//                   if (e.key === '.' && e.currentTarget.value.includes('.')) {
//                     e.preventDefault();
//                   }
//                 }}
//                 onBlur={(e) => {
//                   const val = e.target.value;
//                   if (val && !/^\d+(\.\d{1,2})?$/.test(val)) {
//                     e.target.value = '';
//                     setFormData((prev) => ({ ...prev, price: undefined }));
//                   }
//                 }}
//                 pattern="^\d+(\.\d{0,2})?$"
//                 className="border border-yellow-300 rounded-lg pl-10 pr-4 py-2 w-full focus:ring-2 focus:ring-yellow-500 focus:outline-none bg-white text-sm"
//                 placeholder="Enter price"
//               />
//             </div>
//           </div>
//         </div>

//         {/* Action Buttons */}
//         {isLoading ? (
//           <div className="flex justify-center items-center py-4">
//             <Loader />
//           </div>
//         ) : (
//           <div className="flex justify-end space-x-3">
//             <button
//               type="button"
//               onClick={closeModal}
//               className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed border border-gray-200 flex items-center gap-2"
//             >
//               <FaTimes className="h-4 w-4" />
//               Cancel
//             </button>
//             <button
//               type="submit"
//               className="px-4 py-2 text-sm font-medium text-white rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
//               style={{
//                 background: `linear-gradient(135deg, #8B5CF6 0%, #7C3AED 100%)`
//               }}
//             >
//               <Plus className="h-4 w-4" />
//               Add Test
//             </button>
//           </div>
//         )}
//       </form>
//     </div>
//   );
// };

// export default AddTest;
