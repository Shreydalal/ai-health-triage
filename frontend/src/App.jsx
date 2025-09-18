import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import axios from 'axios';
import io from 'socket.io-client';
import './App.css';

// Import UI components
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from './components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs';
import { Badge } from './components/ui/badge';
import { Alert, AlertDescription } from './components/ui/alert';
import { Textarea } from './components/ui/textarea';
import { Progress } from './components/ui/progress';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from './components/ui/dialog';
import { Checkbox } from './components/ui/checkbox';
import { toast } from 'sonner';
import { Toaster } from './components/ui/sonner';

// Icons
import { Activity, Users, FileText, AlertCircle, Clock, Heart, User, Upload, Shield, Stethoscope, Brain, MessageSquare, Download, Bot, Phone, Hospital, Pill, AlertTriangle } from 'lucide-react';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// Socket.IO connection
let socket = null;

// Authentication Context
const AuthContext = React.createContext();

const useAuth = () => {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// Auth Provider Component
const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (token) {
      // Set default axios header
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      
      // Get user info from token (simple decode)
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setUser({
          id: payload.sub,
          user_type: payload.user_type
        });

        // Initialize socket connection
        socket = io(BACKEND_URL, {
          auth: {
            token: token,
            userId: payload.sub
          }
        });

      } catch (error) {
        console.error('Token decode error:', error);
        logout();
      }
    }
    setLoading(false);
  }, [token]);

  const login = async (email, password) => {
    try {
      const response = await axios.post(`${API}/auth/login`, { email, password });
      const { access_token, user_type, user_id } = response.data;
      
      setToken(access_token);
      localStorage.setItem('token', access_token);
      axios.defaults.headers.common['Authorization'] = `Bearer ${access_token}`;
      
      setUser({ id: user_id, user_type });
      
      toast.success('Login successful!');
      return { success: true, user_type };
    } catch (error) {
      const message = error.response?.data?.detail || 'Login failed';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  const register = async (userData) => {
    try {
      await axios.post(`${API}/auth/register`, userData);
      toast.success('Registration successful! Please login.');
      return { success: true };
    } catch (error) {
      const message = error.response?.data?.detail || 'Registration failed';
      toast.error(message);
      return { success: false, error: message };
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('token');
    delete axios.defaults.headers.common['Authorization'];
    if (socket) {
      socket.disconnect();
      socket = null;
    }
    toast.success('Logged out successfully');
  };

  return (
    <AuthContext.Provider value={{ user, token, login, register, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

// Health Information Signup Component
const HealthInfoSignup = ({ onComplete, userType }) => {
  const [step, setStep] = useState(1);
  const [healthInfo, setHealthInfo] = useState({
    // Basic Demographics
    age: '',
    date_of_birth: '',
    gender: '',
    blood_type: '',
    
    // Critical Medical History
    chronic_conditions: [],
    current_medications: '',
    taking_medications: false,
    
    // Allergies
    drug_allergies: '',
    food_allergies: '',
    
    // Emergency Information
    emergency_contact_name: '',
    emergency_contact_phone: '',
    preferred_hospital: '',
    
    // Insurance
    insurance_provider: '',
    policy_number: ''
  });

  const [doctorInfo, setDoctorInfo] = useState({
    license_number: '',
    specialization: [],
    experience: '',
    consultation_fee: '',
    hospital_affiliation: '',
    location: ''
  });

  const chronicConditions = [
    'Diabetes',
    'Heart Disease',
    'High Blood Pressure',
    'Asthma/Breathing Problems',
    'Cancer (current/past)',
    'None of the above'
  ];

  const specializations = [
    'Cardiology',
    'Emergency Medicine',
    'Internal Medicine',
    'Pulmonology',
    'Neurology',
    'Orthopedics',
    'Pediatrics',
    'Oncology',
    'Psychiatry',
    'General Practice'
  ];

  const hospitals = [
    'City General Hospital',
    'St. Mary\'s Medical Center',
    'Regional Medical Center',
    'University Hospital',
    'Community Health Center'
  ];

  const handleConditionChange = (condition, checked) => {
    if (condition === 'None of the above') {
      if (checked) {
        setHealthInfo(prev => ({ ...prev, chronic_conditions: ['None of the above'] }));
      } else {
        setHealthInfo(prev => ({ ...prev, chronic_conditions: [] }));
      }
    } else {
      setHealthInfo(prev => ({
        ...prev,
        chronic_conditions: checked
          ? [...prev.chronic_conditions.filter(c => c !== 'None of the above'), condition]
          : prev.chronic_conditions.filter(c => c !== condition)
      }));
    }
  };

  const handleSpecializationChange = (spec, checked) => {
    setDoctorInfo(prev => ({
      ...prev,
      specialization: checked
        ? [...prev.specialization, spec]
        : prev.specialization.filter(s => s !== spec)
    }));
  };

  const nextStep = () => {
    if (userType === 'patient' && step < 4) {
      setStep(step + 1);
    } else if (userType === 'doctor' && step < 2) {
      setStep(step + 1);
    } else {
      onComplete(userType === 'patient' ? healthInfo : doctorInfo);
    }
  };

  const prevStep = () => {
    if (step > 1) setStep(step - 1);
  };

  if (userType === 'admin') {
    onComplete(null);
    return null;
  }

  if (userType === 'doctor') {
    return (
      <div className="max-w-2xl mx-auto p-6">
        <div className="mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-gray-900">Doctor Information</h2>
            <Badge variant="outline">Step {step} of 2</Badge>
          </div>
          <Progress value={(step / 2) * 100} className="w-full" />
        </div>

        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Professional Information</CardTitle>
              <CardDescription>Please provide your professional credentials</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Medical License Number *</label>
                <Input
                  value={doctorInfo.license_number}
                  onChange={(e) => setDoctorInfo(prev => ({ ...prev, license_number: e.target.value }))}
                  placeholder="e.g., MD123456"
                  required
                />
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Years of Experience *</label>
                <Input
                  type="number"
                  value={doctorInfo.experience}
                  onChange={(e) => setDoctorInfo(prev => ({ ...prev, experience: e.target.value }))}
                  placeholder="e.g., 10"
                  required
                />
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Consultation Fee (USD) *</label>
                <Input
                  type="number"
                  value={doctorInfo.consultation_fee}
                  onChange={(e) => setDoctorInfo(prev => ({ ...prev, consultation_fee: e.target.value }))}
                  placeholder="e.g., 200"
                  required
                />
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Hospital Affiliation</label>
                <Input
                  value={doctorInfo.hospital_affiliation}
                  onChange={(e) => setDoctorInfo(prev => ({ ...prev, hospital_affiliation: e.target.value }))}
                  placeholder="e.g., City General Hospital"
                />
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Practice Location</label>
                <Input
                  value={doctorInfo.location}
                  onChange={(e) => setDoctorInfo(prev => ({ ...prev, location: e.target.value }))}
                  placeholder="e.g., New York, NY"
                />
              </div>
            </CardContent>
            <CardFooter>
              <Button onClick={nextStep} className="w-full">Continue</Button>
            </CardFooter>
          </Card>
        )}

        {step === 2 && (
          <Card>
            <CardHeader>
              <CardTitle>Specializations</CardTitle>
              <CardDescription>Select your medical specializations</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-4">
                {specializations.map((spec) => (
                  <div key={spec} className="flex items-center space-x-2">
                    <Checkbox
                      id={spec}
                      checked={doctorInfo.specialization.includes(spec)}
                      onCheckedChange={(checked) => handleSpecializationChange(spec, checked)}
                    />
                    <label htmlFor={spec} className="text-sm font-medium">
                      {spec}
                    </label>
                  </div>
                ))}
              </div>
            </CardContent>
            <CardFooter className="flex justify-between">
              <Button onClick={prevStep} variant="outline">Back</Button>
              <Button onClick={nextStep}>Complete Setup</Button>
            </CardFooter>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto p-6">
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-2xl font-bold text-gray-900">Health Information</h2>
          <Badge variant="outline">Step {step} of 4</Badge>
        </div>
        <Progress value={(step / 4) * 100} className="w-full" />
      </div>

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Basic Demographics</CardTitle>
            <CardDescription>Help us understand your basic health profile</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Age</label>
                <Input
                  type="number"
                  value={healthInfo.age}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, age: e.target.value }))}
                  placeholder="Your age"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Date of Birth</label>
                <Input
                  type="date"
                  value={healthInfo.date_of_birth}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, date_of_birth: e.target.value }))}
                />
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Gender</label>
                <select
                  value={healthInfo.gender}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, gender: e.target.value }))}
                  className="w-full h-10 px-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select gender</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Blood Type (if known)</label>
                <select
                  value={healthInfo.blood_type}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, blood_type: e.target.value }))}
                  className="w-full h-10 px-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Unknown</option>
                  <option value="A+">A+</option>
                  <option value="A-">A-</option>
                  <option value="B+">B+</option>
                  <option value="B-">B-</option>
                  <option value="AB+">AB+</option>
                  <option value="AB-">AB-</option>
                  <option value="O+">O+</option>
                  <option value="O-">O-</option>
                </select>
              </div>
            </div>
          </CardContent>
          <CardFooter>
            <Button onClick={nextStep} className="w-full">Continue</Button>
          </CardFooter>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Critical Medical History</CardTitle>
            <CardDescription>Select any chronic conditions you have</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {chronicConditions.map((condition) => (
                <div key={condition} className="flex items-center space-x-2">
                  <Checkbox
                    id={condition}
                    checked={healthInfo.chronic_conditions.includes(condition)}
                    onCheckedChange={(checked) => handleConditionChange(condition, checked)}
                  />
                  <label htmlFor={condition} className="text-sm font-medium">
                    {condition}
                  </label>
                </div>
              ))}
            </div>
          </CardContent>
          <CardFooter className="flex justify-between">
            <Button onClick={prevStep} variant="outline">Back</Button>
            <Button onClick={nextStep}>Continue</Button>
          </CardFooter>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>Current Medications & Allergies</CardTitle>
            <CardDescription>Help us understand your current medications and allergies</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="taking_medications"
                  checked={healthInfo.taking_medications}
                  onCheckedChange={(checked) => setHealthInfo(prev => ({ ...prev, taking_medications: checked }))}
                />
                <label htmlFor="taking_medications" className="text-sm font-medium">
                  Are you currently taking any prescription medications?
                </label>
              </div>
            </div>
            
            {healthInfo.taking_medications && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">List Major Medications</label>
                <Textarea
                  value={healthInfo.current_medications}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, current_medications: e.target.value }))}
                  placeholder="e.g., Lisinopril 10mg daily, Metformin 500mg twice daily"
                  rows={3}
                />
              </div>
            )}
            
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">Drug Allergies</label>
              <Input
                value={healthInfo.drug_allergies}
                onChange={(e) => setHealthInfo(prev => ({ ...prev, drug_allergies: e.target.value }))}
                placeholder="e.g., Penicillin, Aspirin (leave blank if none)"
              />
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">Severe Food Allergies</label>
              <Input
                value={healthInfo.food_allergies}
                onChange={(e) => setHealthInfo(prev => ({ ...prev, food_allergies: e.target.value }))}
                placeholder="e.g., Peanuts, Shellfish (leave blank if none)"
              />
            </div>
          </CardContent>
          <CardFooter className="flex justify-between">
            <Button onClick={prevStep} variant="outline">Back</Button>
            <Button onClick={nextStep}>Continue</Button>
          </CardFooter>
        </Card>
      )}

      {step === 4 && (
        <Card>
          <CardHeader>
            <CardTitle>Emergency & Insurance Information</CardTitle>
            <CardDescription>Important information for emergencies</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Emergency Contact Name *</label>
                <Input
                  value={healthInfo.emergency_contact_name}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, emergency_contact_name: e.target.value }))}
                  placeholder="Full name"
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Emergency Contact Phone *</label>
                <Input
                  value={healthInfo.emergency_contact_phone}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, emergency_contact_phone: e.target.value }))}
                  placeholder="+1234567890"
                  required
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">Preferred Hospital</label>
              <select
                value={healthInfo.preferred_hospital}
                onChange={(e) => setHealthInfo(prev => ({ ...prev, preferred_hospital: e.target.value }))}
                className="w-full h-10 px-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select preferred hospital</option>
                {hospitals.map(hospital => (
                  <option key={hospital} value={hospital}>{hospital}</option>
                ))}
              </select>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Insurance Provider (Optional)</label>
                <Input
                  value={healthInfo.insurance_provider}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, insurance_provider: e.target.value }))}
                  placeholder="e.g., Blue Cross Blue Shield"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Policy Number (Optional)</label>
                <Input
                  value={healthInfo.policy_number}
                  onChange={(e) => setHealthInfo(prev => ({ ...prev, policy_number: e.target.value }))}
                  placeholder="Policy number"
                />
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-between">
            <Button onClick={prevStep} variant="outline">Back</Button>
            <Button onClick={nextStep}>Complete Setup</Button>
          </CardFooter>
        </Card>
      )}
    </div>
  );
};

// Landing Page Component
const LandingPage = () => {
  const { login, register } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [showHealthInfo, setShowHealthInfo] = useState(false);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    name: '',
    phone: '',
    user_type: 'patient'
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (isLogin) {
      const result = await login(formData.email, formData.password);
      if (result.success) {
        // Navigation will be handled by the auth state change
      }
    } else {
      // Show health info collection for new users
      setShowHealthInfo(true);
    }
  };

  const handleHealthInfoComplete = async (healthData) => {
    const userData = {
      ...formData,
      health_info: formData.user_type === 'patient' ? healthData : null,
      doctor_info: formData.user_type === 'doctor' ? healthData : null
    };

    const result = await register(userData);
    if (result.success) {
      setShowHealthInfo(false);
      setIsLogin(true);
      setFormData({ ...formData, password: '' });
    }
  };

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  if (showHealthInfo) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="py-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-bold text-gray-900">Complete Your Profile</h1>
              <Button 
                onClick={() => setShowHealthInfo(false)} 
                variant="outline"
              >
                Back to Registration
              </Button>
            </div>
          </div>
        </div>
        <HealthInfoSignup 
          onComplete={handleHealthInfoComplete} 
          userType={formData.user_type}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-green-50">
      {/* Hero Section */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-blue-600/10 to-green-600/10"></div>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24">
          <div className="text-center">
            <div className="flex justify-center items-center mb-8">
              <div className="bg-white p-6 rounded-2xl shadow-lg border-2 border-blue-200">
                <Brain className="h-16 w-16 text-blue-600" />
              </div>
            </div>
            <h1 className="text-6xl font-bold text-gray-900 mb-6 tracking-tight">
              HealthRank <span className="text-blue-600">AI</span>
            </h1>
            <p className="text-xl text-gray-600 mb-12 max-w-3xl mx-auto leading-relaxed">
              Revolutionary AI-powered triage system that intelligently prioritizes patient care, 
              analyzes medical reports, and connects patients with the right doctors instantly.
            </p>
            
            {/* Feature Cards */}
            <div className="grid md:grid-cols-3 gap-8 mb-16">
              <div className="bg-white p-8 rounded-xl shadow-lg border border-gray-100 hover:shadow-xl transition-all duration-300">
                <div className="bg-blue-100 p-4 rounded-full w-16 h-16 mx-auto mb-4 flex items-center justify-center">
                  <Activity className="h-8 w-8 text-blue-600" />
                </div>
                <h3 className="text-xl font-semibold text-gray-900 mb-3">AI Triage Analysis</h3>
                <p className="text-gray-600">Advanced AI analyzes medical reports and prioritizes patients based on urgency and severity.</p>
              </div>
              
              <div className="bg-white p-8 rounded-xl shadow-lg border border-gray-100 hover:shadow-xl transition-all duration-300">
                <div className="bg-green-100 p-4 rounded-full w-16 h-16 mx-auto mb-4 flex items-center justify-center">
                  <Stethoscope className="h-8 w-8 text-green-600" />
                </div>
                <h3 className="text-xl font-semibold text-gray-900 mb-3">Smart Doctor Matching</h3>
                <p className="text-gray-600">Intelligent matching system connects patients with the most suitable healthcare providers.</p>
              </div>
              
              <div className="bg-white p-8 rounded-xl shadow-lg border border-gray-100 hover:shadow-xl transition-all duration-300">
                <div className="bg-purple-100 p-4 rounded-full w-16 h-16 mx-auto mb-4 flex items-center justify-center">
                  <Shield className="h-8 w-8 text-purple-600" />
                </div>
                <h3 className="text-xl font-semibold text-gray-900 mb-3">Real-time Monitoring</h3>
                <p className="text-gray-600">Hospital admins can monitor critical patients and manage resources in real-time.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Auth Section */}
      <div className="py-16 bg-white">
        <div className="max-w-md mx-auto px-4">
          <Card className="shadow-2xl border-0">
            <CardHeader className="text-center pb-2">
              <CardTitle className="text-2xl font-bold text-gray-900">
                {isLogin ? 'Welcome Back' : 'Join HealthRank AI'}
              </CardTitle>
              <CardDescription className="text-gray-600">
                {isLogin ? 'Sign in to your account' : 'Create your account to get started'}
              </CardDescription>
            </CardHeader>
            
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                {!isLogin && (
                  <>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">Full Name</label>
                      <Input
                        name="name"
                        value={formData.name}
                        onChange={handleInputChange}
                        placeholder="Enter your full name"
                        required
                        className="h-12"
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">Phone Number</label>
                      <Input
                        name="phone"
                        value={formData.phone}
                        onChange={handleInputChange}
                        placeholder="Enter your phone number"
                        required
                        className="h-12"
                      />
                    </div>
                    
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-gray-700">Account Type</label>
                      <select
                        name="user_type"
                        value={formData.user_type}
                        onChange={handleInputChange}
                        className="w-full h-12 px-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="patient">Patient</option>
                        <option value="doctor">Doctor</option>
                        <option value="admin">Hospital Admin</option>
                      </select>
                    </div>
                  </>
                )}
                
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700">Email</label>
                  <Input
                    name="email"
                    type="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="Enter your email"
                    required
                    className="h-12"
                  />
                </div>
                
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700">Password</label>
                  <Input
                    name="password"
                    type="password"
                    value={formData.password}
                    onChange={handleInputChange}
                    placeholder="Enter your password"
                    required
                    className="h-12"
                  />
                </div>
                
                <Button type="submit" className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white font-medium">
                  {isLogin ? 'Sign In' : 'Continue to Health Profile'}
                </Button>
              </form>
            </CardContent>
            
            <CardFooter className="text-center">
              <p className="text-sm text-gray-600">
                {isLogin ? "Don't have an account? " : "Already have an account? "}
                <button
                  type="button"
                  onClick={() => setIsLogin(!isLogin)}
                  className="text-blue-600 hover:text-blue-700 font-medium"
                >
                  {isLogin ? 'Sign up' : 'Sign in'}
                </button>
              </p>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
};

// AI Chat Component
const AIChat = ({ user }) => {
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadChatHistory();
    
    if (socket) {
      socket.on('ai_response', (data) => {
        setMessages(prev => [...prev, {
          type: 'ai',
          message: data.message,
          timestamp: new Date(data.timestamp)
        }]);
        setLoading(false);
      });
    }

    return () => {
      if (socket) {
        socket.off('ai_response');
      }
    };
  }, []);

  const loadChatHistory = async () => {
    try {
      const response = await axios.get(`${API}/patients/chat-history/ai`);
      const formattedMessages = response.data.map(msg => ({
        type: msg.message_type,
        message: msg.message,
        timestamp: new Date(msg.timestamp)
      }));
      setMessages(formattedMessages);
    } catch (error) {
      console.error('Failed to load chat history:', error);
    }
  };

  const sendMessage = async () => {
    if (!inputMessage.trim() || loading) return;

    const userMessage = {
      type: 'user',
      message: inputMessage,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setLoading(true);

    if (socket) {
      socket.emit('ai_chat', {
        user_id: user.id,
        message: inputMessage
      });
    }

    setInputMessage('');
  };

  return (
    <Card className="h-96 flex flex-col">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center space-x-2">
          <Bot className="h-5 w-5 text-blue-600" />
          <span>AI Health Assistant</span>
        </CardTitle>
        <CardDescription>Ask me about your health concerns</CardDescription>
      </CardHeader>
      
      <CardContent className="flex-1 overflow-hidden">
        <div className="h-full overflow-y-auto space-y-3 mb-4">
          {messages.map((msg, index) => (
            <div
              key={index}
              className={`flex ${msg.type === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-xs p-3 rounded-lg ${
                  msg.type === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 text-gray-900'
                }`}
              >
                <p className="text-sm">{msg.message}</p>
                <p className="text-xs opacity-70 mt-1">
                  {msg.timestamp.toLocaleTimeString()}
                </p>
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 p-3 rounded-lg">
                <div className="flex space-x-1">
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
                  <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
                </div>
              </div>
            </div>
          )}
        </div>
      </CardContent>
      
      <CardFooter className="pt-2">
        <div className="flex space-x-2 w-full">
          <Input
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder="Ask about your health..."
            onKeyPress={(e) => e.key === 'Enter' && sendMessage()}
            disabled={loading}
          />
          <Button onClick={sendMessage} disabled={loading}>
            <MessageSquare className="h-4 w-4" />
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
};

// Doctor-Patient Chat Modal
const ChatModal = ({ open, onOpenChange, peerUser }) => {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !peerUser || !user) return;

    const loadHistory = async () => {
      try {
        setLoading(true);
        let res;
        if (user.user_type === 'patient') {
          res = await axios.get(`${API}/patients/chat-history/with/${peerUser.id}`);
        } else if (user.user_type === 'doctor') {
          res = await axios.get(`${API}/doctors/chat-history/${peerUser.id}`);
        }
        const history = (res?.data || []).map(m => ({
          ...m,
          timestamp: m.timestamp ? new Date(m.timestamp) : new Date(),
        }));
        setMessages(history);
      } catch (err) {
        const msg = err.response?.data?.detail || 'Failed to load chat history';
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    };

    loadHistory();

    // Join room for this pair
    try {
      if (socket && user?.id && peerUser?.id) {
        socket.emit('join_chat', {
          user_id: user.id,
          participant_a: user.id,
          participant_b: peerUser.id,
        });
      }
    } catch (e) {
      console.error('join_chat error', e);
    }

    const onReceive = (msg) => {
      // Only consider doctor-patient messages between this pair
      if (
        msg?.chat_type === 'doctor_patient' &&
        ((msg.sender_id === user.id && msg.receiver_id === peerUser.id) ||
         (msg.sender_id === peerUser.id && msg.receiver_id === user.id))
      ) {
        setMessages(prev => [...prev, { ...msg, timestamp: new Date(msg.timestamp) }]);
      }
    };

    socket?.on('receive_message', onReceive);

    return () => {
      socket?.off('receive_message', onReceive);
    };
  }, [open, peerUser, user]);

  const send = async () => {
    if (!input.trim()) return;
    if (!socket) {
      toast.error('Real-time connection not available');
      return;
    }
    const newMsg = {
      sender_id: user.id,
      receiver_id: peerUser.id,
      message: input.trim(),
      message_type: user.user_type === 'doctor' ? 'doctor' : 'user',
      chat_type: 'doctor_patient',
    };
    // Optimistic update
    setMessages(prev => [
      ...prev,
      { ...newMsg, timestamp: new Date() }
    ]);
    setInput('');
    try {
      socket.emit('send_message', newMsg);
    } catch (e) {
      console.error('send_message error', e);
      toast.error('Failed to send message');
    }
  };

  const title = peerUser ? `Chat with ${peerUser.name || 'User'}` : 'Chat';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[90vw] p-0 overflow-hidden">
        <div className="flex flex-col h-[70vh]">
          <div className="px-6 py-4 border-b bg-white">
            <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
            <DialogDescription className="text-sm text-gray-500">
              Secure doctor-patient conversation
            </DialogDescription>
          </div>
          <div className="flex-1 overflow-y-auto p-4 bg-gray-50">
            {loading ? (
              <div className="text-center text-gray-500">Loading chat…</div>
            ) : (
              <div className="space-y-3">
                {messages.map((m, idx) => {
                  const isSelf = m.sender_id === user.id;
                  return (
                    <div key={idx} className={`flex ${isSelf ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[70%] p-3 rounded-lg text-sm ${isSelf ? 'bg-blue-600 text-white' : 'bg-white border'}`}>
                        <div className="whitespace-pre-wrap break-words">{m.message}</div>
                        <div className={`mt-1 text-[10px] ${isSelf ? 'opacity-80' : 'text-gray-500'}`}>
                          {new Date(m.timestamp).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="p-4 border-t bg-white">
            <div className="flex gap-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type your message…"
                onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
              />
              <Button onClick={send} className="bg-blue-600">
                <MessageSquare className="h-4 w-4 mr-1" /> Send
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

// Patient Details Modal for doctors
const PatientDetailsModal = ({ open, onOpenChange, queueItem, onStartChat }) => {
  if (!queueItem) return null;
  const processedAt = queueItem.processed_date ? new Date(queueItem.processed_date).toLocaleString() : '';
  const confidencePct = Math.round((queueItem.confidence || 0) * 100);
  const patient = queueItem.patient_info || {};
  const healthInfo = Array.isArray(queueItem.health_info) ? queueItem.health_info[0] : queueItem.health_info;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[92vw]">
        <DialogHeader>
          <DialogTitle>Patient Details</DialogTitle>
          <DialogDescription>AI triage details and patient information</DialogDescription>
        </DialogHeader>

        <div className="grid md:grid-cols-2 gap-4">
          <Card className="border">
            <CardHeader>
              <CardTitle className="text-base">Patient</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div><strong>Name:</strong> {patient.name || '—'}</div>
              <div><strong>Email:</strong> {patient.email || '—'}</div>
              <div><strong>Phone:</strong> {patient.phone || '—'}</div>
              {healthInfo && (
                <div className="pt-2 text-gray-700">
                  <div><strong>Chronic Conditions:</strong> {(healthInfo.chronic_conditions || []).join(', ') || 'None'}</div>
                  {healthInfo.current_medications && (
                    <div><strong>Medications:</strong> {healthInfo.current_medications}</div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border">
            <CardHeader>
              <CardTitle className="text-base">AI Triage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <strong>Level:</strong>
                <Badge>{queueItem.triage_level}</Badge>
              </div>
              <div><strong>Confidence:</strong> {confidencePct}%</div>
              <div><strong>Processed:</strong> {processedAt}</div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-3 mt-2">
          <div className="text-sm">
            <strong>AI Analysis:</strong>
            <div className="mt-1 p-3 bg-gray-50 rounded border text-gray-800 leading-relaxed">
              {queueItem.explanation || '—'}
            </div>
          </div>
          {!!(queueItem.recommendations && queueItem.recommendations.length) && (
            <div className="text-sm">
              <strong>Recommendations:</strong>
              <ul className="list-disc list-inside mt-1 text-gray-700">
                {queueItem.recommendations.map((r, i) => (<li key={i}>{r}</li>))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="flex items-center justify-between">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={onStartChat} className="bg-green-600 hover:bg-green-700">
            <MessageSquare className="h-4 w-4 mr-2" /> Chat with Patient
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// Patient Dashboard Component
const PatientDashboard = () => {
  const { user, logout } = useAuth();
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [files, setFiles] = useState([]);
  const [triageHistory, setTriageHistory] = useState([]);
  const [healthSummary, setHealthSummary] = useState(null);
  const [doctorRecommendations, setDoctorRecommendations] = useState([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPeer, setChatPeer] = useState(null);

  useEffect(() => {
    fetchPatientData();
  }, []);

  const fetchPatientData = async () => {
    try {
      const [filesRes, triageRes, summaryRes, doctorsRes] = await Promise.all([
        axios.get(`${API}/patients/files`),
        axios.get(`${API}/patients/triage-history`),
        axios.get(`${API}/patients/health-summary`),
        axios.get(`${API}/patients/doctors/recommendations`)
      ]);
      
      setFiles(filesRes.data);
      setTriageHistory(triageRes.data);
      setHealthSummary(summaryRes.data);
      setDoctorRecommendations(doctorsRes.data);
    } catch (error) {
      console.error('Failed to fetch patient data:', error);
      toast.error('Failed to load dashboard data');
    }
  };

  const handleFileUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      toast.error('Please select a file');
      return;
    }

    setUploading(true);
    setUploadProgress(0);

    try {
      // Simulate progress
      const progressInterval = setInterval(() => {
        setUploadProgress(prev => {
          if (prev >= 90) {
            clearInterval(progressInterval);
            return prev;
          }
          return prev + 10;
        });
      }, 200);

      const formData = new FormData();
      formData.append('file', selectedFile);

      const response = await axios.post(`${API}/patients/files/upload`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      clearInterval(progressInterval);
      setUploadProgress(100);

      toast.success('File uploaded and analyzed successfully!');
      setSelectedFile(null);
      fetchPatientData(); // Refresh data
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to upload file');
    } finally {
      setUploading(false);
      setTimeout(() => setUploadProgress(0), 1000);
    }
  };

  const downloadFile = async (fileId, filename) => {
    try {
      const response = await axios.get(`${API}/patients/files/${fileId}/download`, {
        responseType: 'blob',
      });
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      toast.error('Failed to download file');
    }
  };

  const getTriageBadgeColor = (level) => {
    const colors = {
      'Critical': 'bg-red-100 text-red-800 border-red-200',
      'Abnormal': 'bg-orange-100 text-orange-800 border-orange-200',
      'Moderate': 'bg-yellow-100 text-yellow-800 border-yellow-200',
      'Stable': 'bg-blue-100 text-blue-800 border-blue-200',
      'Normal': 'bg-green-100 text-green-800 border-green-200'
    };
    return colors[level] || 'bg-gray-100 text-gray-800 border-gray-200';
  };

  const getTriageIcon = (level) => {
    switch (level) {
      case 'Critical': return <AlertCircle className="h-4 w-4" />;
      case 'Abnormal': return <Clock className="h-4 w-4" />;
      case 'Moderate': return <Activity className="h-4 w-4" />;
      case 'Stable': return <Heart className="h-4 w-4" />;
      case 'Normal': return <Shield className="h-4 w-4" />;
      default: return <Activity className="h-4 w-4" />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <div className="flex items-center space-x-4">
              <div className="bg-blue-100 p-3 rounded-lg">
                <User className="h-8 w-8 text-blue-600" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Patient Dashboard</h1>
                <p className="text-gray-600">Manage your health reports and track your triage status</p>
              </div>
            </div>
            <Button onClick={logout} variant="outline" className="text-gray-600 hover:text-gray-900">
              Logout
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Health Summary Card */}
        {healthSummary && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Heart className="h-5 w-5 text-red-500" />
                <span>Your Health Summary</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid md:grid-cols-3 gap-6">
                <div className="text-center">
                  <div className="text-2xl font-bold text-gray-900">{healthSummary.total_reports}</div>
                  <div className="text-sm text-gray-600">Reports Uploaded</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-red-600">{healthSummary.critical_reports}</div>
                  <div className="text-sm text-gray-600">Critical Reports</div>
                </div>
                <div className="text-center">
                  <Badge variant="outline" className={`text-sm ${
                    healthSummary.risk_level === 'High' ? 'border-red-200 text-red-800' :
                    healthSummary.risk_level === 'Medium' ? 'border-yellow-200 text-yellow-800' :
                    'border-green-200 text-green-800'
                  }`}>
                    {healthSummary.risk_level} Risk
                  </Badge>
                </div>
              </div>
              <div className="mt-4 p-4 bg-blue-50 rounded-lg">
                <p className="text-sm text-gray-700">{healthSummary.ai_summary}</p>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <Tabs defaultValue="upload" className="space-y-6">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="upload" className="flex items-center space-x-2">
                  <Upload className="h-4 w-4" />
                  <span>Upload</span>
                </TabsTrigger>
                <TabsTrigger value="files" className="flex items-center space-x-2">
                  <FileText className="h-4 w-4" />
                  <span>Files</span>
                </TabsTrigger>
                <TabsTrigger value="history" className="flex items-center space-x-2">
                  <Activity className="h-4 w-4" />
                  <span>History</span>
                </TabsTrigger>
                <TabsTrigger value="doctors" className="flex items-center space-x-2">
                  <Stethoscope className="h-4 w-4" />
                  <span>Doctors</span>
                </TabsTrigger>
              </TabsList>

              {/* File Upload Tab */}
              <TabsContent value="upload" className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center space-x-2">
                      <Upload className="h-5 w-5 text-blue-600" />
                      <span>Upload Medical File</span>
                    </CardTitle>
                    <CardDescription>
                      Upload PDF, Word documents, or text files for AI analysis
                    </CardDescription>
                  </CardHeader>
                  
                  <CardContent>
                    <form onSubmit={handleFileUpload} className="space-y-4">
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">Select Medical File</label>
                        <input
                          type="file"
                          accept=".pdf,.docx,.doc,.txt"
                          onChange={(e) => setSelectedFile(e.target.files[0])}
                          className="w-full p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <p className="text-xs text-gray-500">
                          Supported formats: PDF, Word documents (.docx, .doc), Text files (.txt)
                        </p>
                      </div>
                      
                      {uploadProgress > 0 && (
                        <div className="space-y-2">
                          <div className="flex justify-between text-sm">
                            <span>Processing...</span>
                            <span>{uploadProgress}%</span>
                          </div>
                          <Progress value={uploadProgress} className="w-full" />
                        </div>
                      )}
                      
                      <Button 
                        type="submit" 
                        disabled={uploading || !selectedFile}
                        className="w-full bg-blue-600 hover:bg-blue-700"
                      >
                        {uploading ? 'Analyzing...' : 'Upload & Analyze File'}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Files Tab */}
              <TabsContent value="files" className="space-y-6">
                <div className="flex justify-between items-center">
                  <h2 className="text-2xl font-bold text-gray-900">Your Medical Files</h2>
                  <Badge variant="outline" className="text-sm">
                    {files.length} Files
                  </Badge>
                </div>

                {files.length === 0 ? (
                  <Card className="text-center py-12">
                    <CardContent>
                      <FileText className="h-16 w-16 text-gray-400 mx-auto mb-4" />
                      <h3 className="text-lg font-medium text-gray-900 mb-2">No Files Yet</h3>
                      <p className="text-gray-600 mb-4">Upload your first medical file to get started.</p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-4">
                    {files.map((file) => (
                      <Card key={file.id} className="hover:shadow-md transition-shadow">
                        <CardHeader className="pb-4">
                          <div className="flex justify-between items-start">
                            <div className="flex items-center space-x-3">
                              <div className="bg-blue-100 p-2 rounded-lg">
                                <FileText className="h-5 w-5 text-blue-600" />
                              </div>
                              <div>
                                <h3 className="font-medium text-gray-900">{file.original_filename}</h3>
                                <p className="text-sm text-gray-600">
                                  {new Date(file.upload_date).toLocaleDateString()}
                                </p>
                              </div>
                            </div>
                            <div className="flex space-x-2">
                              {file.ai_analysis && (
                                <Badge className={getTriageBadgeColor(file.ai_analysis.triage_level)}>
                                  {file.ai_analysis.triage_level}
                                </Badge>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => downloadFile(file.id, file.original_filename)}
                              >
                                <Download className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </CardHeader>
                        
                        {file.ai_analysis && (
                          <CardContent className="pt-0">
                            <Alert>
                              <AlertCircle className="h-4 w-4" />
                              <AlertDescription className="text-sm">
                                {file.ai_analysis.explanation}
                              </AlertDescription>
                            </Alert>
                          </CardContent>
                        )}
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* Triage History Tab */}
              <TabsContent value="history" className="space-y-6">
                <div className="flex justify-between items-center">
                  <h2 className="text-2xl font-bold text-gray-900">Triage History</h2>
                  <Badge variant="outline" className="text-sm">
                    {triageHistory.length} Reports
                  </Badge>
                </div>

                {triageHistory.length === 0 ? (
                  <Card className="text-center py-12">
                    <CardContent>
                      <Activity className="h-16 w-16 text-gray-400 mx-auto mb-4" />
                      <h3 className="text-lg font-medium text-gray-900 mb-2">No Triage History</h3>
                      <p className="text-gray-600">Upload medical files to see triage analysis history.</p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-6">
                    {triageHistory.map((result) => (
                      <Card key={result.id} className="hover:shadow-md transition-shadow">
                        <CardHeader className="pb-4">
                          <div className="flex justify-between items-start">
                            <div className="flex items-center space-x-3">
                              <div className={`p-2 rounded-lg ${getTriageBadgeColor(result.triage_level).split(' ')[0]}`}>
                                {getTriageIcon(result.triage_level)}
                              </div>
                              <div>
                                <Badge className={getTriageBadgeColor(result.triage_level)}>
                                  {result.triage_level}
                                </Badge>
                                <p className="text-sm text-gray-600 mt-1">
                                  {new Date(result.processed_date).toLocaleDateString('en-US', {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                  })}
                                </p>
                              </div>
                            </div>
                            <Badge variant="outline" className="text-xs">
                              {Math.round(result.confidence * 100)}% confidence
                            </Badge>
                          </div>
                        </CardHeader>
                        
                        <CardContent className="pt-0">
                          <div className="space-y-4">
                            <Alert>
                              <AlertCircle className="h-4 w-4" />
                              <AlertDescription className="text-sm leading-relaxed">
                                {result.explanation}
                              </AlertDescription>
                            </Alert>
                            
                            {result.recommendations && result.recommendations.length > 0 && (
                              <div>
                                <h4 className="font-medium text-gray-900 mb-2">Recommendations:</h4>
                                <ul className="list-disc list-inside space-y-1 text-sm text-gray-600">
                                  {result.recommendations.map((rec, index) => (
                                    <li key={index}>{rec}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* Doctors Tab */}
              <TabsContent value="doctors" className="space-y-6">
                <div className="flex justify-between items-center">
                  <h2 className="text-2xl font-bold text-gray-900">Recommended Doctors</h2>
                  <Badge variant="outline" className="text-sm">
                    {doctorRecommendations.length} Doctors
                  </Badge>
                </div>

                <div className="grid gap-4">
                  {doctorRecommendations.map((doctor) => (
                    <Card key={doctor.id} className="hover:shadow-md transition-shadow">
                      <CardContent className="p-6">
                        <div className="flex justify-between items-start">
                          <div className="flex items-start space-x-4">
                            <div className="bg-green-100 p-3 rounded-lg">
                              <Stethoscope className="h-6 w-6 text-green-600" />
                            </div>
                            
                            <div className="flex-1">
                              <h3 className="text-lg font-semibold text-gray-900">{doctor.name}</h3>
                              <p className="text-gray-600">{doctor.email}</p>
                              <p className="text-gray-600">{doctor.phone}</p>
                              
                              {doctor.doctor_info && (
                                <div className="mt-3 space-y-2">
                                  <div className="flex flex-wrap gap-2">
                                    {doctor.doctor_info.specialization?.map((spec, index) => (
                                      <Badge key={index} variant="outline" className="text-xs">
                                        {spec}
                                      </Badge>
                                    ))}
                                  </div>
                                  <div className="text-sm text-gray-600">
                                    <p>Experience: {doctor.doctor_info.experience} years</p>
                                    {doctor.doctor_info.consultation_fee && (
                                      <p>Fee: ${doctor.doctor_info.consultation_fee}</p>
                                    )}
                                    {doctor.doctor_info.location && (
                                      <p>Location: {doctor.doctor_info.location}</p>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                          
                          <div className="flex flex-col space-y-2">
                            <Badge variant="outline" className="text-xs">
                              {doctor.match_score || 0}% match
                            </Badge>
                            <Button
                              size="sm"
                              className="bg-green-600 hover:bg-green-700"
                              onClick={() => { setChatPeer({ id: doctor.id, name: doctor.name, user_type: 'doctor' }); setChatOpen(true); }}
                            >
                              <MessageSquare className="h-4 w-4 mr-2" />
                              Chat
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </TabsContent>
            </Tabs>
          </div>

          {/* AI Chat Sidebar */}
          <div className="lg:col-span-1">
            <AIChat user={user} />
          </div>
        </div>
        <ChatModal open={chatOpen} onOpenChange={setChatOpen} peerUser={chatPeer} />
      </div>
    </div>
  );
};

// Doctor Dashboard Component (keeping existing functionality)
const DoctorDashboard = () => {
  const { logout } = useAuth();
  const [patientQueue, setPatientQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPeer, setChatPeer] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);

  useEffect(() => {
    fetchPatientQueue();
  }, []);

  const fetchPatientQueue = async () => {
    try {
      const response = await axios.get(`${API}/doctors/patients/queue`);
      setPatientQueue(response.data);
    } catch (error) {
      toast.error('Failed to fetch patient queue');
    } finally {
      setLoading(false);
    }
  };

  const getTriageBadgeColor = (level) => {
    const colors = {
      'Critical': 'bg-red-100 text-red-800 border-red-200',
      'Abnormal': 'bg-orange-100 text-orange-800 border-orange-200',
      'Moderate': 'bg-yellow-100 text-yellow-800 border-yellow-200',
      'Stable': 'bg-blue-100 text-blue-800 border-blue-200',
      'Normal': 'bg-green-100 text-green-800 border-green-200'
    };
    return colors[level] || 'bg-gray-100 text-gray-800 border-gray-200';
  };

  const getTriageIcon = (level) => {
    switch (level) {
      case 'Critical': return <AlertCircle className="h-5 w-5" />;
      case 'Abnormal': return <Clock className="h-5 w-5" />;
      case 'Moderate': return <Activity className="h-5 w-5" />;
      case 'Stable': return <Heart className="h-5 w-5" />;
      case 'Normal': return <Shield className="h-5 w-5" />;
      default: return <Activity className="h-5 w-5" />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <div className="flex items-center space-x-4">
              <div className="bg-green-100 p-3 rounded-lg">
                <Stethoscope className="h-8 w-8 text-green-600" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Doctor Dashboard</h1>
                <p className="text-gray-600">Priority-sorted patient queue based on AI triage</p>
              </div>
            </div>
            <Button onClick={logout} variant="outline" className="text-gray-600 hover:text-gray-900">
              Logout
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-900">Patient Queue</h2>
          <div className="flex items-center space-x-4">
            <Badge variant="outline" className="text-sm">
              {patientQueue.length} Patients
            </Badge>
            <Button onClick={fetchPatientQueue} variant="outline" size="sm">
              Refresh Queue
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
            <p className="text-gray-600 mt-4">Loading patient queue...</p>
          </div>
        ) : patientQueue.length === 0 ? (
          <Card className="text-center py-12">
            <CardContent>
              <Users className="h-16 w-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No Patients in Queue</h3>
              <p className="text-gray-600">All patients have been attended to or no new reports have been uploaded.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {patientQueue.map((patient, index) => (
              <Card key={patient.id} className="hover:shadow-md transition-all duration-200">
                <CardContent className="p-6">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start space-x-4">
                      <div className="flex items-center justify-center w-8 h-8 bg-gray-100 rounded-full text-sm font-medium text-gray-600">
                        {index + 1}
                      </div>
                      
                      <div className="flex-1">
                        <div className="flex items-center space-x-3 mb-2">
                          <h3 className="text-lg font-semibold text-gray-900">
                            {patient.patient_info?.name || 'Unknown Patient'}
                          </h3>
                          <Badge className={getTriageBadgeColor(patient.triage_level)}>
                            <div className="flex items-center space-x-1">
                              {getTriageIcon(patient.triage_level)}
                              <span>{patient.triage_level}</span>
                            </div>
                          </Badge>
                          {patient.doctor_match_score > 0 && (
                            <Badge variant="outline" className="text-xs text-green-600 border-green-200">
                              {patient.doctor_match_score}% match
                            </Badge>
                          )}
                        </div>
                        
                        <div className="space-y-2 text-sm text-gray-600">
                          <p><strong>Email:</strong> {patient.patient_info?.email}</p>
                          <p><strong>Phone:</strong> {patient.patient_info?.phone}</p>
                          <p><strong>Processed:</strong> {new Date(patient.processed_date).toLocaleString()}</p>
                          <p><strong>Confidence:</strong> {Math.round(patient.confidence * 100)}%</p>
                        </div>
                        
                        <div className="mt-3 p-3 bg-gray-50 rounded-lg">
                          <p className="text-sm text-gray-700 leading-relaxed">
                            <strong>AI Analysis:</strong> {patient.explanation}
                          </p>
                        </div>
                        
                        {patient.recommendations && patient.recommendations.length > 0 && (
                          <div className="mt-3">
                            <p className="text-sm font-medium text-gray-900 mb-1">Recommendations:</p>
                            <ul className="list-disc list-inside space-y-1 text-sm text-gray-600">
                              {patient.recommendations.map((rec, recIndex) => (
                                <li key={recIndex}>{rec}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    <div className="flex flex-col space-y-2">
                      <Button
                        size="sm"
                        className="bg-blue-600 hover:bg-blue-700"
                        onClick={() => { setSelectedItem(patient); setDetailsOpen(true); }}
                      >
                        View Details
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setChatPeer({ id: patient.patient_id, name: patient.patient_info?.name || 'Patient', user_type: 'patient' }) || setChatOpen(true)}
                      >
                        <MessageSquare className="h-4 w-4 mr-2" />
                        Chat
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
      <ChatModal open={chatOpen} onOpenChange={setChatOpen} peerUser={chatPeer} />
      <PatientDetailsModal
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        queueItem={selectedItem}
        onStartChat={() => {
          if (selectedItem?.patient_id) {
            setChatPeer({ id: selectedItem.patient_id, name: selectedItem.patient_info?.name || 'Patient', user_type: 'patient' });
            setChatOpen(true);
            setDetailsOpen(false);
          }
        }}
      />
    </div>
  );
};

// Admin Dashboard Component (keeping existing functionality)
const AdminDashboard = () => {
  const { logout } = useAuth();
  const [stats, setStats] = useState(null);
  const [criticalPatients, setCriticalPatients] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      const [statsResponse, criticalResponse] = await Promise.all([
        axios.get(`${API}/admin/dashboard/stats`),
        axios.get(`${API}/admin/patients/critical`)
      ]);
      
      setStats(statsResponse.data);
      setCriticalPatients(criticalResponse.data);
    } catch (error) {
      toast.error('Failed to fetch dashboard data');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <div className="flex items-center space-x-4">
              <div className="bg-purple-100 p-3 rounded-lg">
                <Shield className="h-8 w-8 text-purple-600" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
                <p className="text-gray-600">Monitor hospital operations and critical patients</p>
              </div>
            </div>
            <Button onClick={logout} variant="outline" className="text-gray-600 hover:text-gray-900">
              Logout
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center">
                <div className="bg-blue-100 p-3 rounded-lg">
                  <Users className="h-6 w-6 text-blue-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600">Total Patients</p>
                  <p className="text-2xl font-bold text-gray-900">{stats?.total_patients || 0}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center">
                <div className="bg-green-100 p-3 rounded-lg">
                  <Stethoscope className="h-6 w-6 text-green-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600">Total Doctors</p>
                  <p className="text-2xl font-bold text-gray-900">{stats?.total_doctors || 0}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center">
                <div className="bg-yellow-100 p-3 rounded-lg">
                  <FileText className="h-6 w-6 text-yellow-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600">Reports Analyzed</p>
                  <p className="text-2xl font-bold text-gray-900">{stats?.total_reports || 0}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center">
                <div className="bg-red-100 p-3 rounded-lg">
                  <AlertCircle className="h-6 w-6 text-red-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600">Critical Patients</p>
                  <p className="text-2xl font-bold text-red-600">
                    {stats?.triage_stats?.find(s => s._id === 'Critical')?.count || 0}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Critical Patients Alert */}
        {criticalPatients.length > 0 && (
          <Alert className="mb-8 border-red-200 bg-red-50">
            <AlertCircle className="h-4 w-4 text-red-600" />
            <AlertDescription className="text-red-800">
              <strong>Alert:</strong> {criticalPatients.length} critical patient{criticalPatients.length > 1 ? 's' : ''} requiring immediate attention.
            </AlertDescription>
          </Alert>
        )}

        {/* Critical Patients List */}
        <div className="space-y-6">
          <h2 className="text-2xl font-bold text-gray-900">Critical Patients</h2>
          
          {criticalPatients.length === 0 ? (
            <Card className="text-center py-12">
              <CardContent>
                <Shield className="h-16 w-16 text-green-400 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No Critical Patients</h3>
                <p className="text-gray-600">All patients are currently stable. Great job!</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {criticalPatients.map((patient) => (
                <Card key={patient.id} className="border-red-200 bg-red-50">
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between">
                      <div className="flex items-start space-x-4">
                        <div className="bg-red-100 p-3 rounded-lg">
                          <AlertCircle className="h-6 w-6 text-red-600" />
                        </div>
                        
                        <div className="flex-1">
                          <div className="flex items-center space-x-3 mb-2">
                            <h3 className="text-lg font-semibold text-gray-900">
                              {patient.patient_info?.name || 'Unknown Patient'}
                            </h3>
                            <Badge className="bg-red-100 text-red-800 border-red-200">
                              CRITICAL
                            </Badge>
                          </div>
                          
                          <div className="space-y-2 text-sm text-gray-700">
                            <p><strong>Email:</strong> {patient.patient_info?.email}</p>
                            <p><strong>Phone:</strong> {patient.patient_info?.phone}</p>
                            <p><strong>Analyzed:</strong> {new Date(patient.processed_date).toLocaleString()}</p>
                            <p><strong>Confidence:</strong> {Math.round(patient.confidence * 100)}%</p>
                          </div>
                          
                          <div className="mt-3 p-3 bg-white rounded-lg border border-red-200">
                            <p className="text-sm text-gray-800 leading-relaxed">
                              <strong>AI Analysis:</strong> {patient.explanation}
                            </p>
                          </div>
                        </div>
                      </div>
                      
                      <Button className="bg-red-600 hover:bg-red-700 text-white">
                        Contact Emergency Team
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Main App Component
const App = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading HealthRank AI...</p>
        </div>
      </div>
    );
  }

  // Route based on user type
  const getDashboard = () => {
    if (!user) return <LandingPage />;
    
    switch (user.user_type) {
      case 'patient':
        return <PatientDashboard />;
      case 'doctor':
        return <DoctorDashboard />;
      case 'admin':
        return <AdminDashboard />;
      default:
        return <LandingPage />;
    }
  };

  return (
    <BrowserRouter>
      <div className="App">
        {getDashboard()}
        <Toaster position="top-right" />
      </div>
    </BrowserRouter>
  );
};

// Root App with Auth Provider
const AppWithAuth = () => {
  return (
    <AuthProvider>
      <App />
    </AuthProvider>
  );
};

export default AppWithAuth;